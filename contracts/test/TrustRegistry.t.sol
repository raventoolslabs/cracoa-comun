// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {TrustRegistry} from "../src/TrustRegistry.sol";

contract TrustRegistryTest is Test {
    bytes9 constant REGISTRAR = "PRB000001";
    bytes9 constant CA_ONE = "PRB000003";
    bytes9 constant CA_TWO = "PRB000004";
    bytes9 constant CITY = "PRB000010";
    uint8 constant CERTIFICATE_TYPE = 11;
    uint256 constant CERTIFICATES = 1 << CERTIFICATE_TYPE;
    uint64 constant START = 1_800_000_000;

    address signerA = makeAddr("signerA");
    address signerB = makeAddr("signerB");
    address caOne = makeAddr("caOne");
    address caTwo = makeAddr("caTwo");
    address city = makeAddr("city");
    address stranger = makeAddr("stranger");

    TrustRegistry registry;

    function setUp() public {
        vm.warp(START);
        registry = new TrustRegistry(REGISTRAR, signerA, signerB);
        _confirmed(_accept(CA_ONE, caOne));
        vm.prank(caOne);
        registry.addOrganism(CITY, "City", city, CERTIFICATES, "city-1");
    }

    function _accept(bytes9 code, address account) private pure returns (bytes memory) {
        return abi.encodeCall(TrustRegistry.acceptAuthority, (code, "CA", account, "ca-1", "endorsement-1"));
    }

    function _propose(bytes memory call) private returns (uint256) {
        vm.prank(signerA);
        return registry.propose(call);
    }

    function _confirmed(bytes memory call) private {
        uint256 id = _propose(call);
        vm.prank(signerB);
        registry.confirm(id);
    }

    function _confirmFails(bytes memory call, bytes4 err) private {
        uint256 id = _propose(call);
        vm.prank(signerB);
        vm.expectRevert(err);
        registry.confirm(id);
    }

    // --- Dos firmas ---

    function test_ListChangesOnlyWithTwoSigners() public {
        uint256 id = _propose(_accept(CA_TWO, caTwo));
        assertEq(registry.authorityCodes().length, 1);

        vm.prank(signerA);
        vm.expectRevert(TrustRegistry.SameSigner.selector);
        registry.confirm(id);

        vm.prank(signerB);
        registry.confirm(id);
        assertEq(registry.authorityCodes().length, 2);
        assertEq(registry.getAuthority(CA_TWO).acceptedAt, START);

        vm.prank(signerB);
        vm.expectRevert(TrustRegistry.NotPending.selector);
        registry.confirm(id);
    }

    function test_RejectedProposalCannotBeConfirmed() public {
        uint256 id = _propose(_accept(CA_TWO, caTwo));
        vm.prank(signerA);
        registry.reject(id);

        vm.prank(signerB);
        vm.expectRevert(TrustRegistry.NotPending.selector);
        registry.confirm(id);
    }

    function test_OnlySignersPropose() public {
        address[3] memory others = [caOne, city, stranger];
        uint256 id = _propose(_accept(CA_TWO, caTwo));
        for (uint256 i; i < others.length; i++) {
            vm.startPrank(others[i]);
            vm.expectRevert(TrustRegistry.NotAllowed.selector);
            registry.propose(_accept(CA_TWO, caTwo));
            vm.expectRevert(TrustRegistry.NotAllowed.selector);
            registry.confirm(id);
            vm.expectRevert(TrustRegistry.NotAllowed.selector);
            registry.reject(id);
            vm.stopPrank();
        }
    }

    /// Ni una entidad certificadora ni un firmante solo tocan la lista directamente.
    function test_NobodySkipsTheTwoSigners() public {
        bytes[4] memory calls = [
            _accept(CA_TWO, caTwo),
            abi.encodeCall(TrustRegistry.setAuthorityKey, (CA_ONE, "ca-2", "endorsement-2")),
            abi.encodeCall(TrustRegistry.revokeAuthorityKey, (CA_ONE, 0, START)),
            abi.encodeCall(TrustRegistry.removeAuthority, (CA_ONE))
        ];
        address[4] memory callers = [caOne, caTwo, signerA, stranger];
        for (uint256 i; i < calls.length; i++) {
            for (uint256 j; j < callers.length; j++) {
                vm.prank(callers[j]);
                (bool success, bytes memory result) = address(registry).call(calls[i]);
                assertFalse(success);
                assertEq(bytes4(result), TrustRegistry.NotAllowed.selector);
            }
        }
    }

    function test_SignersMustBeTwo() public {
        vm.expectRevert(TrustRegistry.InvalidData.selector);
        new TrustRegistry(REGISTRAR, signerA, signerA);
    }

    // --- Entidades certificadoras ---

    function test_AuthorityNeedsEndorsementAndFreeAccount() public {
        _confirmFails(
            abi.encodeCall(TrustRegistry.acceptAuthority, (CA_TWO, "CA", caTwo, "ca", "")),
            TrustRegistry.InvalidData.selector
        );
        _confirmFails(_accept(CA_ONE, caTwo), TrustRegistry.AlreadyRegistered.selector);
        _confirmFails(_accept(CA_TWO, caOne), TrustRegistry.AlreadyRegistered.selector);
        _confirmFails(_accept(CA_TWO, city), TrustRegistry.AlreadyRegistered.selector);
    }

    function test_AuthorityKeyChangeKeepsTheOldOne() public {
        vm.warp(START + 10);
        _confirmed(abi.encodeCall(TrustRegistry.setAuthorityKey, (CA_ONE, "ca-2", "endorsement-2")));

        TrustRegistry.Key[] memory keys = registry.getAuthority(CA_ONE).keys;
        assertEq(keys.length, 2);
        assertEq(keys[0].certificate, "ca-1");
        assertEq(keys[0].validUntil, START + 10);
        assertEq(uint8(keys[0].closure), uint8(TrustRegistry.Closure.Replaced));
        assertEq(keys[1].endorsement, "endorsement-2");
        assertEq(keys[1].validUntil, 0);
    }

    function test_RemovedAuthorityStopsEverythingBelow() public {
        _confirmed(abi.encodeCall(TrustRegistry.removeAuthority, (CA_ONE)));
        assertFalse(registry.canIssue(city, CERTIFICATE_TYPE));
        // Sigue ahí para comprobar lo antiguo.
        assertEq(registry.getOrganism(CITY).keys.length, 1);

        vm.startPrank(caOne);
        vm.expectRevert(TrustRegistry.Inactive.selector);
        registry.addOrganism("PRB000011", "Other", stranger, CERTIFICATES, "other");
        vm.expectRevert(TrustRegistry.Inactive.selector);
        registry.setOrganismKey(CITY, "city-2");
        vm.stopPrank();
    }

    // --- Organismos ---

    function test_OnlyAnAcceptedAuthorityAddsOrganisms() public {
        address[4] memory others = [caTwo, city, signerA, stranger];
        for (uint256 i; i < others.length; i++) {
            vm.prank(others[i]);
            vm.expectRevert(TrustRegistry.NotAllowed.selector);
            registry.addOrganism("PRB000011", "Other", makeAddr("other"), CERTIFICATES, "other");
        }
    }

    function test_AuthorityOnlyTouchesItsOrganisms() public {
        _confirmed(_accept(CA_TWO, caTwo));
        address[3] memory others = [caTwo, city, stranger];
        for (uint256 i; i < others.length; i++) {
            vm.startPrank(others[i]);
            vm.expectRevert(TrustRegistry.NotAllowed.selector);
            registry.setOrganismKey(CITY, "city-2");
            vm.expectRevert(TrustRegistry.NotAllowed.selector);
            registry.revokeOrganismKey(CITY, 0, START);
            vm.expectRevert(TrustRegistry.NotAllowed.selector);
            registry.removeOrganism(CITY);
            vm.stopPrank();
        }
    }

    function test_AuthorityAccountCannotIssue() public {
        vm.prank(caOne);
        vm.expectRevert(TrustRegistry.AlreadyRegistered.selector);
        registry.addOrganism("PRB000011", "Itself", caOne, CERTIFICATES, "self");
    }

    function test_OrganismKeyChangeKeepsTheOldOne() public {
        vm.warp(START + 10);
        vm.prank(caOne);
        registry.setOrganismKey(CITY, "city-2");

        TrustRegistry.Key[] memory keys = registry.getOrganism(CITY).keys;
        assertEq(keys.length, 2);
        assertEq(keys[0].certificate, "city-1");
        assertEq(keys[0].validUntil, START + 10);
        assertEq(keys[1].validFrom, START + 10);
        assertTrue(registry.canIssue(city, CERTIFICATE_TYPE));
    }

    function test_RevokedKeyStopsIssuingUntilThereIsAnother() public {
        vm.warp(START + 100);
        vm.startPrank(caOne);
        registry.revokeOrganismKey(CITY, 0, START + 40);
        assertFalse(registry.canIssue(city, CERTIFICATE_TYPE));

        registry.setOrganismKey(CITY, "city-2");
        assertTrue(registry.canIssue(city, CERTIFICATE_TYPE));

        // La nueva no pisa la fecha de la revocación.
        TrustRegistry.Key memory old = registry.getOrganism(CITY).keys[0];
        assertEq(old.validUntil, START + 40);
        assertEq(uint8(old.closure), uint8(TrustRegistry.Closure.Revoked));
        vm.stopPrank();
    }

    function test_RevocationDateOnlyMovesBack() public {
        vm.warp(START + 100);
        vm.startPrank(caOne);
        vm.expectRevert(TrustRegistry.InvalidDate.selector);
        registry.revokeOrganismKey(CITY, 0, START + 101);
        vm.expectRevert(TrustRegistry.InvalidDate.selector);
        registry.revokeOrganismKey(CITY, 0, START - 1);

        registry.setOrganismKey(CITY, "city-2");
        vm.warp(START + 200);
        vm.expectRevert(TrustRegistry.InvalidDate.selector);
        registry.revokeOrganismKey(CITY, 0, START + 150);
        registry.revokeOrganismKey(CITY, 0, START + 50);
        assertEq(registry.getOrganism(CITY).keys[0].validUntil, START + 50);

        vm.expectRevert(TrustRegistry.Unknown.selector);
        registry.revokeOrganismKey(CITY, 2, START + 200);
        vm.stopPrank();
    }

    function test_RemovedOrganismCannotIssueNorComeBack() public {
        vm.startPrank(caOne);
        registry.removeOrganism(CITY);
        assertFalse(registry.canIssue(city, CERTIFICATE_TYPE));
        vm.expectRevert(TrustRegistry.Inactive.selector);
        registry.setOrganismKey(CITY, "city-2");
        vm.expectRevert(TrustRegistry.AlreadyRegistered.selector);
        registry.addOrganism(CITY, "City", stranger, CERTIFICATES, "city-2");
        vm.stopPrank();
    }

    function test_OnlyIssuesItsDocumentTypes() public view {
        assertTrue(registry.canIssue(city, CERTIFICATE_TYPE));
        assertFalse(registry.canIssue(city, 8));
        assertFalse(registry.canIssue(stranger, CERTIFICATE_TYPE));
        assertFalse(registry.canIssue(caOne, CERTIFICATE_TYPE));
    }

    /// Con el tamaño real de un certificado y una firma ML-DSA-65, cabe en un bloque de la red.
    function test_RealSizesFitInABlock() public {
        bytes memory call = abi.encodeCall(
            TrustRegistry.acceptAuthority, (CA_TWO, "CA", caTwo, vm.randomBytes(5600), vm.randomBytes(3309))
        );
        uint256 id = _propose(call);
        uint256 proposeGas = vm.lastFrameGas().gasTotalUsed;
        vm.prank(signerB);
        registry.confirm(id);
        assertLt(proposeGas, 15_000_000);
        assertLt(vm.lastFrameGas().gasTotalUsed, 15_000_000);
    }
}
