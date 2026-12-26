//! Genera la prueba «empadronada desde antes de `limit`»: la entrada (Witness::encode) por stdin y la prueba, en bincode, por
//! stdout. Lo lanza comun-api. La entrada lleva la fecha: ni se escribe ni se cuenta en los errores.

use std::io::{Read, Write};

use risc0_zkvm::{default_prover, ExecutorEnv, ProverOpts};

/// Compilado y guardado en el repo: en otra máquina podría salir distinto, y quien verifica solo acepta este.
/// Lo comprueba host/tests/program.rs.
const PROGRAM: &[u8] = include_bytes!("../registered_before.bin");

fn main() -> anyhow::Result<()> {
    let mut input = Vec::new();
    std::io::stdin().read_to_end(&mut input)?;
    let env = ExecutorEnv::builder().write_slice(&input).build()?;
    let receipt = default_prover().prove_with_opts(env, PROGRAM, &ProverOpts::default())?.receipt;
    std::io::stdout().write_all(&bincode::serialize(&receipt)?)?;
    Ok(())
}
