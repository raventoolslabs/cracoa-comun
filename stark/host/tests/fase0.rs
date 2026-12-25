// Los criterios de la fase 0: la prueba se verifica, y una fecha o una raíz alteradas se rechazan.
use host::{issue, prove, signature_is_valid, verify, witness};

const LIMIT: u32 = 20230101;

#[test]
fn accepts_a_true_condition_and_rejects_tampering() {
    let issued = issue();
    let root = issued.tree.root();
    assert!(signature_is_valid(&issued.verifying_key, &root, &issued.signature));

    let good = witness(&issued, LIMIT);
    let receipt = prove(&good, false).expect("prueba").receipt;
    verify(&receipt, &root, LIMIT).expect("verifica");

    // Raíz alterada: la prueba es buena, pero no de este documento.
    let mut other = root;
    other[0] ^= 1;
    assert!(verify(&receipt, &other, LIMIT).is_err());
    // Ni de otro límite.
    assert!(verify(&receipt, &root, LIMIT + 1).is_err());

    // Fecha alterada: cumple la condición, pero ya no lleva a la raíz firmada.
    let mut forged = good.clone();
    forged.value = "20190101".into();
    let forged_receipt = prove(&forged, false).expect("la guest no sabe cuál es la raíz buena").receipt;
    assert!(verify(&forged_receipt, &root, LIMIT).is_err());
}

#[test]
fn cannot_prove_a_false_condition() {
    let issued = issue();
    assert!(prove(&witness(&issued, 20200101), false).is_err());
}

#[test]
fn rejects_a_root_signed_by_someone_else() {
    let (a, b) = (issue(), issue());
    assert!(!signature_is_valid(&b.verifying_key, &a.tree.root(), &a.signature));
}
