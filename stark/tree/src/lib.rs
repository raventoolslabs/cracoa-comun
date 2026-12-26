//! Árbol de datos v1 (docs/formato-arbol.md): lo comparten la guest y el host.
#![no_std]

extern crate alloc;

use alloc::{string::String, vec, vec::Vec};
use risc0_zkvm::sha::{Impl, Sha256};
use serde::{Deserialize, Serialize};

pub type Hash = [u8; 32];

pub const REGISTERED_SINCE: &str = "registered_since";
pub const ROOT_CONTEXT: &[u8] = b"cracoa-comun:root:v1";

fn sha(parts: &[&[u8]]) -> Hash {
    Impl::hash_bytes(&parts.concat()).as_bytes().try_into().expect("32 bytes")
}

pub fn leaf(salt: &[u8; 16], key: &str, value: &str) -> Hash {
    sha(&[&[0x00], salt, key.as_bytes(), &[0x1f], value.as_bytes()])
}

pub fn node(left: &Hash, right: &Hash) -> Hash {
    // En la pila: dentro de la guest cada página de memoria tocada cuesta ciclos.
    let mut data = [0x01; 65];
    data[1..33].copy_from_slice(left);
    data[33..].copy_from_slice(right);
    Impl::hash_bytes(&data).as_bytes().try_into().expect("32 bytes")
}

pub fn padding() -> Hash {
    sha(&[&[0x02]])
}

/// La raíz a la que lleva una hoja con su camino; el bit `i` del índice dice el lado en el nivel `i`.
pub fn root_from_path(mut hash: Hash, index: u32, path: &[Hash]) -> Hash {
    for (level, sibling) in path.iter().enumerate() {
        hash = if index >> level & 1 == 0 { node(&hash, sibling) } else { node(sibling, &hash) };
    }
    hash
}

/// `YYYYMMDD` → entero comparable; `None` si no son ocho dígitos.
pub fn parse_date(value: &str) -> Option<u32> {
    if value.len() != 8 || !value.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    value.parse().ok()
}

/// Lo que lee la guest antes del camino: fecha[8] ‖ sal[16] ‖ índice ‖ límite ‖ profundidad (enteros de 32 bits, LE).
pub const HEAD_LEN: usize = 36;

/// Entrada privada de la guest: el dato, su sal y su camino. `limit` es público y acaba en el journal.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Witness {
    pub value: String,
    pub salt: [u8; 16],
    pub index: u32,
    pub path: Vec<Hash>,
    pub limit: u32,
}

impl Witness {
    /// Bytes fijos en vez de serde, que gastaba la mayor parte de los ciclos.
    pub fn encode(&self) -> Vec<u8> {
        let ints = [self.index, self.limit, self.path.len() as u32].map(u32::to_le_bytes);
        [self.value.as_bytes(), &self.salt, &ints.concat(), &self.path.concat()].concat()
    }
}

/// Lo único que publica la prueba.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub struct Claim {
    pub root: Hash,
    pub limit: u32,
}

impl Claim {
    pub fn encode(&self) -> [u8; 36] {
        let mut out = [0; 36];
        out[..32].copy_from_slice(&self.root);
        out[32..].copy_from_slice(&self.limit.to_le_bytes());
        out
    }

    pub fn decode(journal: &[u8]) -> Option<Self> {
        let journal: &[u8; 36] = journal.try_into().ok()?;
        Some(Self {
            root: journal[..32].try_into().ok()?,
            limit: u32::from_le_bytes(journal[32..].try_into().ok()?),
        })
    }
}

/// Variante de referencia: además verifica la firma ML-DSA-65 de la raíz dentro de la prueba.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SignedWitness {
    pub witness: Witness,
    pub verifying_key: Vec<u8>,
    pub signature: Vec<u8>,
}

pub struct Tree {
    levels: Vec<Vec<Hash>>,
}

impl Tree {
    pub fn new(mut leaves: Vec<Hash>) -> Self {
        leaves.resize(leaves.len().next_power_of_two(), padding());
        let mut levels = vec![leaves];
        while levels.last().expect("hojas").len() > 1 {
            let next = levels.last().expect("nivel").chunks(2).map(|p| node(&p[0], &p[1])).collect();
            levels.push(next);
        }
        Self { levels }
    }

    pub fn root(&self) -> Hash {
        self.levels.last().expect("raíz")[0]
    }

    pub fn path(&self, index: usize) -> Vec<Hash> {
        let depth = self.levels.len() - 1;
        (0..depth).map(|level| self.levels[level][(index >> level) ^ 1]).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_leaf_path_leads_to_the_root() {
        let leaves: Vec<Hash> = (0..6u8).map(|i| leaf(&[i; 16], "k", "v")).collect();
        let tree = Tree::new(leaves.clone());
        for (i, l) in leaves.iter().enumerate() {
            assert_eq!(root_from_path(*l, i as u32, &tree.path(i)), tree.root());
        }
        assert_ne!(root_from_path(leaves[0], 1, &tree.path(0)), tree.root());
    }

    /// El mismo certificado, con las mismas sales y la misma raíz, está en packages/core/tests/disclosure.test.ts.
    #[test]
    fn gives_the_same_root_as_typescript() {
        let fields = [
            ("name", "Ana García López"),
            ("dni_code", "ficticio-0000000000000000"),
            ("municipality", "Madrid"),
            ("address", "Calle Mayor 1, 3.º B"),
            (REGISTERED_SINCE, "20210315"),
            ("household", "2"),
            ("holder_key", "ficticia-0000000000000000"),
            ("issued_on", "20261226"),
        ];
        let leaves: Vec<Hash> = (0u8..).zip(fields).map(|(i, (k, v))| leaf(&[i; 16], k, v)).collect();
        let hex = |hash: Hash| hash.iter().map(|b| alloc::format!("{b:02x}")).collect::<String>();
        assert_eq!(hex(Tree::new(leaves.clone()).root()), "ba264ecfa09f33c07be2d1c5d81b0827b1a92b390c02849a171b08d3c00459b8");
        // Con relleno: seis datos, hasta ocho hojas.
        assert_eq!(hex(Tree::new(leaves[..6].to_vec()).root()), "547e688e8085d30da1b576700085914d84715bde093922ceec2ef730998eae5a");
    }

    #[test]
    fn dates_are_eight_digits() {
        assert_eq!(parse_date("20210315"), Some(20210315));
        assert_eq!(parse_date("2021-03-15"), None);
        assert_eq!(parse_date("+2021031"), None);
    }
}
