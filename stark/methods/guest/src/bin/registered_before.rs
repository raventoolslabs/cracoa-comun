//! «Empadronada desde antes de `limit`»: demuestra que la fecha está en el árbol y es anterior, sin publicarla.
#![no_std]
#![no_main]

use comun_tree::{leaf, node, parse_date, Claim, HEAD_LEN, REGISTERED_SINCE};
use risc0_zkvm::guest::env;

risc0_zkvm::guest::entry!(main);

fn main() {
    let mut head = [0u8; HEAD_LEN];
    env::read_slice(&mut head);
    let int = |at: usize| u32::from_le_bytes(head[at..at + 4].try_into().expect("4 bytes"));
    let value = core::str::from_utf8(&head[..8]).expect("fecha YYYYMMDD");
    let salt = head[8..24].try_into().expect("16 bytes");
    let (index, limit, depth) = (int(24), int(28), int(32));

    let date = parse_date(value).expect("fecha YYYYMMDD");
    assert!(date < limit, "no cumple la condición");

    // La clave va fija: no sirve otra hoja del árbol con una fecha cualquiera.
    let mut root = leaf(&salt, REGISTERED_SINCE, value);
    let mut sibling = [0u8; 32];
    for level in 0..depth {
        env::read_slice(&mut sibling);
        root = if index >> level & 1 == 0 { node(&root, &sibling) } else { node(&sibling, &root) };
    }

    env::commit_slice(&Claim { root, limit }.encode());
}
