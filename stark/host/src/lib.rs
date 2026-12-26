//! Host de la fase 0: emite un certificado ficticio, prueba la condición y la verifica.

use anyhow::{bail, ensure, Context, Result};
use comun_tree::{leaf, Claim, Hash, SignedWitness, Tree, Witness, REGISTERED_SINCE, ROOT_CONTEXT};
use methods::{REGISTERED_BEFORE_ELF, REGISTERED_BEFORE_ID, REGISTERED_BEFORE_MLDSA_ELF};
use ml_dsa::{EncodedSignature, EncodedVerifyingKey, ExpandedSigningKey, MlDsa65, Signature, VerifyingKey};
use risc0_zkvm::{default_executor, default_prover, ExecutorEnv, ProveInfo, ProverOpts, Receipt};

/// Las claves del certificado de empadronamiento, en su orden (docs/formato-arbol.md).
pub const FIELDS: [(&str, &str); 8] = [
    ("name", "Ana García López"),
    ("dni_code", "ficticio-0000000000000000"),
    ("municipality", "Madrid"),
    ("address", "Calle Mayor 1, 3.º B"),
    (REGISTERED_SINCE, "20210315"),
    ("household", "2"),
    ("holder_key", "ficticia-0000000000000000"),
    ("issued_on", "20261226"),
];

pub const REGISTERED_SINCE_INDEX: usize = 4;

pub struct Issued {
    pub tree: Tree,
    pub salts: Vec<[u8; 16]>,
    pub verifying_key: Vec<u8>,
    pub signature: Vec<u8>,
}

fn random<const N: usize>() -> [u8; N] {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes).expect("CSPRNG");
    bytes
}

/// El organismo simulado: sal por dato, árbol y raíz firmada con ML-DSA-65.
pub fn issue() -> Issued {
    let salts: Vec<[u8; 16]> = FIELDS.iter().map(|_| random()).collect();
    let tree = Tree::new(FIELDS.iter().zip(&salts).map(|((k, v), s)| leaf(s, k, v)).collect());

    let key = ExpandedSigningKey::<MlDsa65>::from_seed(&random::<32>().into());
    let signature = key.sign_deterministic(&tree.root(), ROOT_CONTEXT).expect("firma");

    Issued {
        tree,
        salts,
        verifying_key: key.verifying_key().encode().to_vec(),
        signature: signature.encode().to_vec(),
    }
}

/// Fuera de la prueba, como hará quien verifica: el organismo ya es público.
pub fn signature_is_valid(verifying_key: &[u8], root: &Hash, signature: &[u8]) -> bool {
    let (Ok(vk), Ok(sig)) = (
        EncodedVerifyingKey::<MlDsa65>::try_from(verifying_key),
        EncodedSignature::<MlDsa65>::try_from(signature),
    ) else {
        return false;
    };
    let Some(sig) = Signature::<MlDsa65>::decode(&sig) else { return false };
    VerifyingKey::<MlDsa65>::decode(&vk).verify_with_context(root, ROOT_CONTEXT, &sig)
}

pub fn witness(issued: &Issued, limit: u32) -> Witness {
    let i = REGISTERED_SINCE_INDEX;
    Witness {
        value: FIELDS[i].1.to_string(),
        salt: issued.salts[i],
        index: i as u32,
        path: issued.tree.path(i),
        limit,
    }
}

/// `succinct`: una sola prueba STARK recursiva, de tamaño fijo; sin él, una por segmento.
pub fn prove(witness: &Witness, succinct: bool) -> Result<ProveInfo> {
    let env = ExecutorEnv::builder().write_slice(&witness.encode()).build()?;
    let opts = if succinct { ProverOpts::succinct() } else { ProverOpts::default() };
    default_prover().prove_with_opts(env, REGISTERED_BEFORE_ELF, &opts)
}

/// Ciclos y log2 del tamaño de cada segmento, sin generar la prueba: para optimizar la guest en segundos.
pub fn cycles(issued: &Issued, witness: &Witness, with_signature: bool) -> Result<Vec<(u32, u32)>> {
    let session = if with_signature {
        default_executor().execute(signed_env(issued, witness)?, REGISTERED_BEFORE_MLDSA_ELF)?
    } else {
        let env = ExecutorEnv::builder().write_slice(&witness.encode()).build()?;
        default_executor().execute(env, REGISTERED_BEFORE_ELF)?
    };
    Ok(session.segments.iter().map(|s| (s.cycles, s.po2)).collect())
}

fn signed_env(issued: &Issued, witness: &Witness) -> Result<ExecutorEnv<'static>> {
    let input = SignedWitness {
        witness: witness.clone(),
        verifying_key: issued.verifying_key.clone(),
        signature: issued.signature.clone(),
    };
    ExecutorEnv::builder().write(&input)?.build()
}

pub fn prove_with_signature(issued: &Issued, witness: &Witness) -> Result<ProveInfo> {
    default_prover().prove(signed_env(issued, witness)?, REGISTERED_BEFORE_MLDSA_ELF)
}

/// Lo que hace quien verifica: la prueba es de este programa y habla de la raíz firmada y del límite pedido.
pub fn verify(receipt: &Receipt, root: &Hash, limit: u32) -> Result<()> {
    receipt.verify(REGISTERED_BEFORE_ID)?;
    let claim = Claim::decode(&receipt.journal.bytes).context("journal con otro formato")?;
    ensure!(claim.limit == limit, "la prueba es de otro límite");
    if &claim.root != root {
        bail!("la prueba es de otra raíz");
    }
    Ok(())
}
