// El programa guardado en prover/ es el del código, y su identificador, el que exige la web.
use methods::REGISTERED_BEFORE_ID;
use risc0_zkvm::{compute_image_id, sha::Digest};

#[test]
fn the_stored_program_is_the_one_in_the_code() {
    let id = compute_image_id(include_bytes!("../../prover/registered_before.bin")).expect("programa");
    assert_eq!(id, Digest::from(REGISTERED_BEFORE_ID), "copia el .bin de target/riscv-guest a prover/");
    let web = include_str!("../../../packages/core/src/residence.ts");
    assert!(web.contains(&id.to_string()), "actualiza RESIDENCE_PROGRAM en @comun/core/residence: {id}");
}
