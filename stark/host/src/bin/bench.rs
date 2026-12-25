//! Las medidas de la fase 0. Sin argumentos lanza cada modo en un proceso propio, para que la memoria pico sea la
//! suya, e imprime la tabla de docs/fase-0.md. Deja las pruebas en target/fase0/ para medir verify-wasm.
//! Con `cycles` solo cuenta ciclos, sin probar.
use std::{env, fs, process::Command, time::Instant};

use host::{cycles, issue, prove, prove_with_signature, witness};
use methods::{REGISTERED_BEFORE_ID, REGISTERED_BEFORE_MLDSA_ID};
use risc0_zkvm::{sha::Digest, Receipt};

const LIMIT: u32 = 20230101;
const VERIFY_RUNS: u32 = 10;
const MODES: [&str; 3] = ["composite", "succinct", "mldsa"];

fn peak_rss_mb() -> f64 {
    let status = fs::read_to_string("/proc/self/status").unwrap_or_default();
    let kb = status
        .lines()
        .find_map(|l| l.strip_prefix("VmHWM:"))
        .and_then(|v| v.trim().trim_end_matches("kB").trim().parse::<f64>().ok())
        .unwrap_or(0.0);
    kb / 1024.0
}

fn measure(mode: &str) -> anyhow::Result<String> {
    let issued = issue();
    let w = witness(&issued, LIMIT);
    let (mut seconds, mut last) = (Vec::new(), None);

    // La referencia con la firma dentro tarda minutos y no decide nada: con una ronda basta.
    for _ in 0..if mode == "mldsa" { 1 } else { 3 } {
        let start = Instant::now();
        let info = match mode {
            "composite" => prove(&w, false)?,
            "succinct" => prove(&w, true)?,
            _ => prove_with_signature(&issued, &w)?,
        };
        seconds.push(start.elapsed().as_secs_f64());
        last = Some(info);
    }
    let info = last.expect("una ronda al menos");
    let id: Digest = if mode == "mldsa" { REGISTERED_BEFORE_MLDSA_ID } else { REGISTERED_BEFORE_ID }.into();
    let receipt: Receipt = info.receipt;
    let bytes = bincode::serialize(&receipt)?;

    let start = Instant::now();
    for _ in 0..VERIFY_RUNS {
        receipt.verify(id)?;
    }
    let verify_ms = start.elapsed().as_secs_f64() * 1000.0 / VERIFY_RUNS as f64;

    fs::create_dir_all("target/fase0")?;
    fs::write(format!("target/fase0/{mode}.bin"), &bytes)?;
    fs::write(format!("target/fase0/{mode}.id"), hex(id.as_bytes()))?;

    let mean = seconds.iter().sum::<f64>() / seconds.len() as f64;
    let min = seconds.iter().cloned().fold(f64::MAX, f64::min);
    Ok(format!(
        "| {mode} | {} | {} | {} | {mean:.1} | {min:.1} | {:.0} | {:.0} | {verify_ms:.1} |",
        info.stats.user_cycles,
        info.stats.total_cycles,
        info.stats.segments,
        peak_rss_mb(),
        bytes.len() as f64 / 1024.0,
    ))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn main() -> anyhow::Result<()> {
    if let Some(mode) = env::args().nth(1) {
        if mode == "cycles" {
            let issued = issue();
            for with_signature in [false, true] {
                println!("firma dentro: {with_signature}, (ciclos, po2): {:?}", cycles(&issued, &witness(&issued, LIMIT), with_signature)?);
            }
            return Ok(());
        }
        println!("{}", measure(&mode)?);
        return Ok(());
    }

    println!("| Modo | Ciclos de la guest | Ciclos totales | Segmentos | Prueba, media (s) | Prueba, mejor (s) | Memoria pico (MB) | Tamaño (KB) | Verificación en servidor (ms) |");
    println!("|---|---|---|---|---|---|---|---|---|");
    let me = env::current_exe()?;
    for mode in MODES {
        let out = Command::new(&me).arg(mode).output()?;
        if !out.status.success() {
            anyhow::bail!("{mode}: {}", String::from_utf8_lossy(&out.stderr));
        }
        print!("{}", String::from_utf8_lossy(&out.stdout));
    }
    Ok(())
}
