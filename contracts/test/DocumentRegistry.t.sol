// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;

import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Test} from "forge-std/Test.sol";
import {DocumentRegistry, IERC5192} from "../src/DocumentRegistry.sol";
import {TrustRegistry} from "../src/TrustRegistry.sol";

contract DocumentRegistryTest is Test {
    bytes9 constant BULLETIN = "PRB000002";
    bytes9 constant CITY = "PRB000010";
    uint8 constant CERTIFICATE = 11;
    uint64 constant START = 1_800_000_000;
    uint32 constant TODAY = 2027_01_15;
    bytes32 constant ROOT = keccak256("root");
    // El mismo caso que en packages/core/tests/csv.test.ts.
    string constant CSV = "7K4QM2XH9TRBVW3E5PZCJ8NFAD6G";
    bytes30 constant ID = "8K19KC00DNR03B4ARX0073420BJ5RQ";

    address signerA = makeAddr("signerA");
    address signerB = makeAddr("signerB");
    address ca = makeAddr("ca");
    address city = makeAddr("city");
    address bulletin = makeAddr("bulletin");
    address stranger = makeAddr("stranger");

    TrustRegistry trust;
    DocumentRegistry registry;
    uint256 token;

    function setUp() public {
        vm.warp(START);
        trust = new TrustRegistry("PRB000001", signerA, signerB);
        vm.prank(signerA);
        trust.propose(abi.encodeCall(TrustRegistry.acceptAuthority, ("PRB000003", "CA", ca, "ca", "endorsement")));
        vm.prank(signerB);
        trust.confirm(0);
        vm.startPrank(ca);
        // También publicaciones: aun así, no puede registrar documentos públicos.
        trust.addOrganism(CITY, "City", city, 1 << CERTIFICATE | 1 << 8, "city");
        trust.addOrganism(BULLETIN, "Bulletin", bulletin, 1 << 8, "bulletin");
        vm.stopPrank();

        registry = new DocumentRegistry(trust, BULLETIN);
        token = registry.tokenIdOf(ID);
    }

    function _entries(bytes30 id, uint8 documentType, uint32 day, uint64 expiresAt, bytes32 root)
        private
        pure
        returns (DocumentRegistry.Entry[] memory entries)
    {
        entries = new DocumentRegistry.Entry[](1);
        entries[0] = DocumentRegistry.Entry(id, documentType, day, expiresAt, root);
    }

    function _register(uint64 expiresAt) private {
        vm.prank(city);
        registry.registerBatch(_entries(ID, CERTIFICATE, TODAY, expiresAt, ROOT));
    }

    function _status() private view returns (uint8) {
        return uint8(registry.statusOf(token));
    }

    // --- Registro ---

    /// Los que manda como mucho el emisor (register-certificates.handler.ts), en la mitad del gas de un bloque.
    function test_AFullBatchFitsInABlock() public {
        DocumentRegistry.Entry[] memory entries = new DocumentRegistry.Entry[](100);
        for (uint256 i; i < 100; i++) {
            bytes30 id =
                bytes30(abi.encodePacked("0000000000000000000000000000", uint8(48 + i / 10), uint8(48 + i % 10)));
            entries[i] = DocumentRegistry.Entry(id, CERTIFICATE, TODAY, START + 90 days, ROOT);
        }
        vm.prank(city);
        uint256 before = gasleft();
        registry.registerBatch(entries);
        assertLt(before - gasleft(), 15_000_000);
        assertEq(registry.balanceOf(city), 100);
    }

    function test_BatchBelongsToTheOrganism() public {
        DocumentRegistry.Entry[] memory entries = new DocumentRegistry.Entry[](2);
        entries[0] = DocumentRegistry.Entry(ID, CERTIFICATE, TODAY, 0, ROOT);
        entries[1] = DocumentRegistry.Entry("000000000000000000000000000000", CERTIFICATE, TODAY, 0, ROOT);
        vm.prank(city);
        registry.registerBatch(entries);

        assertEq(registry.balanceOf(city), 2);
        assertEq(registry.ownerOf(token), city);
        DocumentRegistry.Document memory document = registry.getDocument(token);
        assertEq(document.organism, CITY);
        assertEq(document.contentHash, ROOT);
        assertEq(document.registeredAt, START);
        assertEq(document.csv, "");
        assertEq(document.url, "");
        assertEq(_status(), uint8(DocumentRegistry.Status.Active));
    }

    function test_AHundredFitInABlock() public {
        DocumentRegistry.Entry[] memory entries = new DocumentRegistry.Entry[](100);
        for (uint256 i; i < entries.length; i++) {
            entries[i] = DocumentRegistry.Entry(registry.documentIdOf(vm.toString(i)), CERTIFICATE, TODAY, 0, ROOT);
        }
        vm.prank(city);
        registry.registerBatch(entries);
        assertLt(vm.lastFrameGas().gasTotalUsed, 25_000_000);
    }

    function test_OnlyWhoCanIssueThatType() public {
        address[4] memory others = [stranger, ca, bulletin, signerA];
        for (uint256 i; i < others.length; i++) {
            vm.prank(others[i]);
            vm.expectRevert(DocumentRegistry.NotAllowed.selector);
            registry.registerBatch(_entries(ID, CERTIFICATE, TODAY, 0, ROOT));
        }
        vm.prank(city);
        vm.expectRevert(DocumentRegistry.NotAllowed.selector);
        registry.registerBatch(_entries(ID, 1, TODAY, 0, ROOT));
    }

    function test_RevokedKeyStopsNewDocumentsButKeepsOldOnes() public {
        _register(0);
        vm.warp(START + 10);
        vm.prank(ca);
        trust.revokeOrganismKey(CITY, 0, START + 5);

        vm.prank(city);
        vm.expectRevert(DocumentRegistry.NotAllowed.selector);
        registry.registerBatch(_entries("000000000000000000000000000000", CERTIFICATE, TODAY, 0, ROOT));
        assertEq(_status(), uint8(DocumentRegistry.Status.Active));
    }

    function test_CannotBeRegisteredTwice() public {
        _register(0);
        vm.prank(city);
        vm.expectRevert(DocumentRegistry.AlreadyRegistered.selector);
        registry.registerBatch(_entries(ID, CERTIFICATE, TODAY, 0, keccak256("other")));
    }

    function test_RejectsInvalidData() public {
        DocumentRegistry.Entry[][8] memory invalid = [
            _entries("ANA GARCIA LOPEZ 12345678Z", CERTIFICATE, TODAY, 0, ROOT),
            _entries("8K19KC00DNR03B4ARX0073420BJ5R", CERTIFICATE, TODAY, 0, ROOT),
            _entries("8K19KC00DNR03B4ARX0073420BJ5RU", CERTIFICATE, TODAY, 0, ROOT),
            _entries(ID, CERTIFICATE, TODAY, 0, 0),
            _entries(ID, CERTIFICATE, TODAY, START, ROOT),
            _entries(ID, CERTIFICATE, 2027_13_01, 0, ROOT),
            _entries(ID, CERTIFICATE, 2027_01_00, 0, ROOT),
            _entries(ID, CERTIFICATE, 270115, 0, ROOT)
        ];
        vm.startPrank(city);
        for (uint256 i; i < invalid.length; i++) {
            vm.expectRevert(DocumentRegistry.InvalidData.selector);
            registry.registerBatch(invalid[i]);
        }
        vm.stopPrank();
    }

    // --- Públicos ---

    function test_OnlyTheBulletinPublishes() public {
        address[4] memory others = [city, ca, signerA, stranger];
        for (uint256 i; i < others.length; i++) {
            vm.prank(others[i]);
            vm.expectRevert(DocumentRegistry.NotAllowed.selector);
            registry.registerPublic(CSV, TODAY, ROOT, "https://comun.example.com");
        }

        vm.prank(bulletin);
        assertEq(registry.registerPublic(CSV, TODAY, ROOT, "https://comun.example.com"), token);
        DocumentRegistry.Document memory document = registry.getDocument(token);
        assertEq(document.csv, CSV);
        assertEq(document.documentType, 8);
        assertEq(registry.ownerOf(token), bulletin);
    }

    function test_PublicNeedsAValidCsvAndLink() public {
        vm.startPrank(bulletin);
        vm.expectRevert(DocumentRegistry.InvalidData.selector);
        registry.registerPublic("7K4QM2XH9TRBVW3E5PZCJ8NFAD6", TODAY, ROOT, "https://comun.example.com");
        vm.expectRevert(DocumentRegistry.InvalidData.selector);
        registry.registerPublic("7k4qm2xh9trbvw3e5pzcj8nfad6g", TODAY, ROOT, "https://comun.example.com");
        vm.expectRevert(DocumentRegistry.InvalidData.selector);
        registry.registerPublic(CSV, TODAY, ROOT, "");
        vm.stopPrank();
    }

    function test_DocumentIdMatchesTheLibrary() public view {
        assertEq(registry.documentIdOf(CSV), ID);
    }

    // --- Revocación y caducidad ---

    function test_OnlyTheIssuerRevokes() public {
        _register(0);
        address[4] memory others = [stranger, ca, bulletin, signerA];
        for (uint256 i; i < others.length; i++) {
            vm.prank(others[i]);
            vm.expectRevert(DocumentRegistry.NotAllowed.selector);
            registry.revoke(token);
        }

        vm.startPrank(city);
        registry.revoke(token);
        assertEq(_status(), uint8(DocumentRegistry.Status.Revoked));
        // Sigue existiendo, y no se puede volver a registrar para darlo por bueno.
        assertEq(registry.ownerOf(token), city);
        vm.expectRevert(DocumentRegistry.AlreadyRevoked.selector);
        registry.revoke(token);
        vm.expectRevert(DocumentRegistry.AlreadyRegistered.selector);
        registry.registerBatch(_entries(ID, CERTIFICATE, TODAY, 0, ROOT));
        vm.stopPrank();
    }

    function test_Expires() public {
        _register(START + 100);
        vm.warp(START + 99);
        assertEq(_status(), uint8(DocumentRegistry.Status.Active));
        vm.warp(START + 100);
        assertEq(_status(), uint8(DocumentRegistry.Status.Expired));
    }

    function test_UnknownDocument() public {
        assertEq(_status(), uint8(DocumentRegistry.Status.Unknown));
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, token));
        registry.getDocument(token);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, token));
        registry.revoke(token);
    }

    // --- No transferible ---

    function test_CannotBeTransferred() public {
        _register(0);
        assertTrue(registry.locked(token));
        assertTrue(registry.supportsInterface(type(IERC5192).interfaceId));
        assertEq(type(IERC5192).interfaceId, bytes4(0xb45a3c0e));

        vm.startPrank(city);
        vm.expectRevert(DocumentRegistry.NotTransferable.selector);
        registry.transferFrom(city, stranger, token);
        vm.expectRevert(DocumentRegistry.NotTransferable.selector);
        registry.safeTransferFrom(city, stranger, token);
        vm.expectRevert(DocumentRegistry.NotTransferable.selector);
        registry.approve(stranger, token);
        vm.expectRevert(DocumentRegistry.NotTransferable.selector);
        registry.setApprovalForAll(stranger, true);
        vm.stopPrank();
        assertEq(registry.ownerOf(token), city);
    }

    // --- Metadatos ENI ---

    function _json() private view returns (string memory) {
        bytes memory uri = bytes(registry.tokenURI(token));
        uint256 prefix = bytes("data:application/json;base64,").length;
        bytes memory encoded = new bytes(uri.length - prefix);
        for (uint256 i; i < encoded.length; i++) {
            encoded[i] = uri[prefix + i];
        }
        return string(Base64.decode(string(encoded)));
    }

    function test_PersonalDocumentMetadata() public {
        _register(0);
        string memory json = _json();
        assertEq(vm.parseJsonString(json, ".eni.Identificador"), "ES_PRB000010_2027_8K19KC00DNR03B4ARX0073420BJ5RQ");
        assertEq(vm.parseJsonString(json, ".eni.Organo"), "PRB000010");
        assertEq(vm.parseJsonString(json, ".eni.FechaCaptura"), "2027-01-15");
        assertEq(vm.parseJsonString(json, ".eni.TipoDocumental"), "TD11");
        assertEq(vm.parseJsonBytes32(json, ".complementarios.RaizDatos"), ROOT);
        assertEq(vm.parseJsonString(json, ".complementarios.Estado"), "vigente");
        assertFalse(vm.keyExistsJson(json, ".eni.CSV"));
        assertFalse(vm.keyExistsJson(json, ".complementarios.HashPDF"));
        assertFalse(vm.keyExistsJson(json, ".complementarios.Enlace"));
    }

    function test_PublicDocumentMetadata() public {
        string memory url = 'https://comun.example.com/"x"';
        vm.startPrank(bulletin);
        registry.registerPublic(CSV, TODAY, ROOT, url);
        registry.revoke(token);
        vm.stopPrank();

        string memory json = _json();
        assertEq(vm.parseJsonString(json, ".eni.CSV"), CSV);
        assertEq(vm.parseJsonString(json, ".eni.TipoDocumental"), "TD08");
        assertEq(vm.parseJsonBytes32(json, ".complementarios.HashPDF"), ROOT);
        assertEq(vm.parseJsonString(json, ".complementarios.Enlace"), url);
        assertEq(vm.parseJsonString(json, ".complementarios.Estado"), "revocado");
        assertFalse(vm.keyExistsJson(json, ".complementarios.RaizDatos"));
    }
}
