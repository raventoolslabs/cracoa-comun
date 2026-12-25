//! Referencia de la fase 0: lo mismo y además la firma ML-DSA-65 de la raíz, para medir lo que cuesta dentro.
#![no_std]
#![no_main]

use comun_tree::{leaf, parse_date, root_from_path, Claim, SignedWitness, REGISTERED_SINCE, ROOT_CONTEXT};
use ml_dsa::{EncodedSignature, EncodedVerifyingKey, MlDsa65, Signature, VerifyingKey};
use risc0_zkvm::guest::env;
use risc0_zkvm::sha::{Impl, Sha256};

risc0_zkvm::guest::entry!(main);

fn main() {
    let s: SignedWitness = env::read();
    let w = s.witness;
    let date = parse_date(&w.value).expect("fecha YYYYMMDD");
    assert!(date < w.limit, "no cumple la condición");
    let root = root_from_path(leaf(&w.salt, REGISTERED_SINCE, &w.value), w.index, &w.path);

    let vk_bytes = EncodedVerifyingKey::<MlDsa65>::try_from(s.verifying_key.as_slice()).expect("clave");
    let sig_bytes = EncodedSignature::<MlDsa65>::try_from(s.signature.as_slice()).expect("firma");
    let vk = VerifyingKey::<MlDsa65>::decode(&vk_bytes);
    let sig = Signature::<MlDsa65>::decode(&sig_bytes).expect("firma");
    assert!(vk.verify_with_context(&root, ROOT_CONTEXT, &sig), "firma no válida");

    // Con la huella de la clave: quien verifica sabe qué organismo firmó.
    let vk_hash: [u8; 32] = Impl::hash_bytes(&s.verifying_key).as_bytes().try_into().expect("32 bytes");
    env::commit(&(Claim { root, limit: w.limit }, vk_hash));
}
