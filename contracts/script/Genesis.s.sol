// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {TrustRegistry} from "../src/TrustRegistry.sol";

/// Los dos contratos ya inscritos, para el bloque génesis. Lo ejecuta network/setup.ts, que pone las claves y se queda
/// del estado resultante solo con estas dos direcciones. Pasa por las mismas funciones y permisos que cualquier cambio.
// Test, y no Script, por deployCodeTo: despliega en la dirección que se le diga.
contract Genesis is Test {
    address constant TRUST_REGISTRY = 0x0000000000000000000000000000000000c0a001;
    address constant DOCUMENT_REGISTRY = 0x0000000000000000000000000000000000c0a002;

    string private input;

    function run() external {
        input = vm.readFile("out/genesis-input.json");
        vm.warp(vm.parseJsonUint(input, ".timestamp"));

        bytes9 registrar = _code(".registrar");
        bytes9 bulletin = _code(".bulletin");
        address signerA = vm.parseJsonAddress(input, ".signerA");
        address signerB = vm.parseJsonAddress(input, ".signerB");
        deployCodeTo("TrustRegistry.sol:TrustRegistry", abi.encode(registrar, signerA, signerB), TRUST_REGISTRY);
        deployCodeTo("DocumentRegistry.sol:DocumentRegistry", abi.encode(TRUST_REGISTRY, bulletin), DOCUMENT_REGISTRY);

        TrustRegistry trust = TrustRegistry(TRUST_REGISTRY);
        address authority = vm.parseJsonAddress(input, ".authority.account");
        vm.prank(signerA);
        uint256 id = trust.propose(
            abi.encodeCall(
                TrustRegistry.acceptAuthority,
                (
                    _code(".authority"),
                    vm.parseJsonString(input, ".authority.name"),
                    authority,
                    vm.parseJsonBytes(input, ".authority.certificate"),
                    vm.parseJsonBytes(input, ".authority.endorsement")
                )
            )
        );
        vm.prank(signerB);
        trust.confirm(id);

        vm.startPrank(authority);
        // El registrador firma inscripciones, no documentos.
        _addOrganism(trust, registrar, ".registrar", 0);
        _addOrganism(trust, bulletin, ".bulletin", 1 << 8);
        vm.stopPrank();

        vm.dumpState("out/genesis-state.json");
    }

    function _addOrganism(TrustRegistry trust, bytes9 code, string memory key, uint256 documentTypes) private {
        trust.addOrganism(
            code,
            vm.parseJsonString(input, string.concat(key, ".name")),
            vm.parseJsonAddress(input, string.concat(key, ".account")),
            documentTypes,
            vm.parseJsonBytes(input, string.concat(key, ".certificate"))
        );
    }

    function _code(string memory key) private view returns (bytes9) {
        return bytes9(bytes(vm.parseJsonString(input, string.concat(key, ".code"))));
    }
}
