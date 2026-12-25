use risc0_zkvm::{sha::Digest, Receipt};
use wasm_bindgen::prelude::*;

/// Verifica una prueba (bincode) contra el image id del programa (32 bytes) y devuelve el journal.
#[wasm_bindgen]
pub fn verify(receipt: &[u8], image_id: &[u8]) -> Result<Vec<u8>, JsError> {
    let receipt: Receipt = bincode::deserialize(receipt).map_err(|e| JsError::new(&e.to_string()))?;
    let id = Digest::try_from(image_id).map_err(|e| JsError::new(&e.to_string()))?;
    receipt.verify(id).map_err(|e| JsError::new(&e.to_string()))?;
    Ok(receipt.journal.bytes)
}
