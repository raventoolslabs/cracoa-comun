// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;

/// Quién puede emitir documentos y con qué claves. Aquí se controla quién escribe; las firmas ML-DSA de los
/// certificados las comprueba quien verifica, fuera de la cadena. Nada se borra: hace falta para los documentos antiguos.
contract TrustRegistry {
    enum Closure {
        None,
        Replaced,
        Revoked,
        Removed
    }

    enum ProposalStatus {
        None,
        Pending,
        Confirmed,
        Rejected
    }

    /// Vale para lo registrado en [validFrom, validUntil); con validUntil a 0, sigue abierta.
    struct Key {
        // X.509 en DER: lleva dentro la clave pública ML-DSA-65.
        bytes certificate;
        // Solo en entidades certificadoras: la firma ML-DSA del registrador que la inscribe.
        bytes endorsement;
        uint64 validFrom;
        uint64 validUntil;
        Closure closure;
    }

    struct Authority {
        string name;
        address account;
        uint64 acceptedAt;
        uint64 removedAt;
        Key[] keys;
    }

    struct Organism {
        string name;
        // La única que puede crear y revocar sus documentos.
        address account;
        bytes9 authority;
        // El bit n es el tipo documental TDn del ENI.
        uint256 documentTypes;
        uint64 addedAt;
        uint64 removedAt;
        Key[] keys;
    }

    struct Proposal {
        address proposer;
        ProposalStatus status;
        bytes call;
    }

    /// El organismo cuya clave firma las inscripciones de las entidades certificadoras.
    bytes9 public immutable REGISTRAR;
    address public immutable SIGNER_A;
    address public immutable SIGNER_B;

    bytes9[] private _authorityCodes;
    bytes9[] private _organismCodes;
    mapping(bytes9 code => Authority) private _authorities;
    mapping(bytes9 code => Organism) private _organisms;
    mapping(address account => bytes9 code) public authorityOf;
    mapping(address account => bytes9 code) public organismOf;
    Proposal[] private _proposals;

    event Proposed(uint256 indexed id, address indexed proposer);
    event Resolved(uint256 indexed id, address indexed signer, ProposalStatus status);
    event AuthorityUpdated(bytes9 indexed code);
    event OrganismUpdated(bytes9 indexed code);

    error NotAllowed();
    error SameSigner();
    error NotPending();
    error Unknown();
    error AlreadyRegistered();
    error Inactive();
    error InvalidData();
    error InvalidDate();

    modifier onlySigner() {
        if (msg.sender != SIGNER_A && msg.sender != SIGNER_B) revert NotAllowed();
        _;
    }

    /// Solo desde confirm: con las dos firmas.
    modifier onlyConfirmed() {
        if (msg.sender != address(this)) revert NotAllowed();
        _;
    }

    constructor(bytes9 registrar, address signerA, address signerB) {
        if (registrar == 0 || signerA == address(0) || signerB == address(0) || signerA == signerB) {
            revert InvalidData();
        }
        REGISTRAR = registrar;
        SIGNER_A = signerA;
        SIGNER_B = signerB;
    }

    // --- Lista de entidades certificadoras: la cambia el registrador, con dos firmas ---

    /// `call` es la llamada, codificada, a una de las funciones onlyConfirmed.
    function propose(bytes calldata call) external onlySigner returns (uint256 id) {
        id = _proposals.length;
        _proposals.push(Proposal(msg.sender, ProposalStatus.Pending, call));
        emit Proposed(id, msg.sender);
    }

    function confirm(uint256 id) external onlySigner {
        Proposal storage proposal = _pending(id);
        if (msg.sender == proposal.proposer) revert SameSigner();
        proposal.status = ProposalStatus.Confirmed;

        (bool success, bytes memory result) = address(this).call(proposal.call);
        if (!success) {
            assembly ("memory-safe") {
                revert(add(result, 32), mload(result))
            }
        }
        emit Resolved(id, msg.sender, ProposalStatus.Confirmed);
    }

    /// Sirve también para que quien propuso se retracte.
    function reject(uint256 id) external onlySigner {
        _pending(id).status = ProposalStatus.Rejected;
        emit Resolved(id, msg.sender, ProposalStatus.Rejected);
    }

    function acceptAuthority(
        bytes9 code,
        string calldata name,
        address account,
        bytes calldata certificate,
        bytes calldata endorsement
    ) external onlyConfirmed {
        Authority storage entry = _authorities[code];
        _checkNew(code, name, account, entry.acceptedAt);
        entry.name = name;
        entry.account = account;
        entry.acceptedAt = uint64(block.timestamp);
        authorityOf[account] = code;
        _authorityCodes.push(code);
        _addAuthorityKey(entry, certificate, endorsement);
        emit AuthorityUpdated(code);
    }

    function setAuthorityKey(bytes9 code, bytes calldata certificate, bytes calldata endorsement)
        external
        onlyConfirmed
    {
        _addAuthorityKey(_activeAuthority(code), certificate, endorsement);
        emit AuthorityUpdated(code);
    }

    function revokeAuthorityKey(bytes9 code, uint256 index, uint64 since) external onlyConfirmed {
        Authority storage entry = _authorities[code];
        if (entry.acceptedAt == 0) revert Unknown();
        _revokeKey(entry.keys, index, since);
        emit AuthorityUpdated(code);
    }

    /// Sus organismos dejan de poder emitir; lo ya emitido se sigue comprobando.
    // ponytail: esos organismos no pueden pasar a otra entidad; se añade el traspaso cuando haga falta.
    function removeAuthority(bytes9 code) external onlyConfirmed {
        Authority storage entry = _activeAuthority(code);
        entry.removedAt = uint64(block.timestamp);
        _closeLastKey(entry.keys, Closure.Removed);
        emit AuthorityUpdated(code);
    }

    // --- Organismos: cada entidad certificadora, solo los suyos ---

    function addOrganism(
        bytes9 code,
        string calldata name,
        address account,
        uint256 documentTypes,
        bytes calldata certificate
    ) external {
        bytes9 authorityCode = authorityOf[msg.sender];
        if (authorityCode == 0) revert NotAllowed();
        _activeAuthority(authorityCode);

        Organism storage entry = _organisms[code];
        _checkNew(code, name, account, entry.addedAt);
        entry.name = name;
        entry.account = account;
        entry.authority = authorityCode;
        entry.documentTypes = documentTypes;
        entry.addedAt = uint64(block.timestamp);
        organismOf[account] = code;
        _organismCodes.push(code);
        _addKey(entry.keys, certificate, "");
        emit OrganismUpdated(code);
    }

    function setOrganismKey(bytes9 code, bytes calldata certificate) external {
        Organism storage entry = _ownOrganism(code);
        if (entry.removedAt != 0) revert Inactive();
        _addKey(entry.keys, certificate, "");
        emit OrganismUpdated(code);
    }

    /// `since` puede ser anterior a hoy: desde cuándo la clave no es de fiar.
    function revokeOrganismKey(bytes9 code, uint256 index, uint64 since) external {
        _revokeKey(_ownOrganism(code).keys, index, since);
        emit OrganismUpdated(code);
    }

    function removeOrganism(bytes9 code) external {
        Organism storage entry = _ownOrganism(code);
        if (entry.removedAt != 0) revert Inactive();
        entry.removedAt = uint64(block.timestamp);
        _closeLastKey(entry.keys, Closure.Removed);
        emit OrganismUpdated(code);
    }

    // --- Lectura, sin permiso ---

    function authorityCodes() external view returns (bytes9[] memory) {
        return _authorityCodes;
    }

    function organismCodes() external view returns (bytes9[] memory) {
        return _organismCodes;
    }

    function getAuthority(bytes9 code) external view returns (Authority memory) {
        if (_authorities[code].acceptedAt == 0) revert Unknown();
        return _authorities[code];
    }

    function getOrganism(bytes9 code) external view returns (Organism memory) {
        if (_organisms[code].addedAt == 0) revert Unknown();
        return _organisms[code];
    }

    function proposalCount() external view returns (uint256) {
        return _proposals.length;
    }

    function getProposal(uint256 id) external view returns (Proposal memory) {
        if (id >= _proposals.length) revert Unknown();
        return _proposals[id];
    }

    /// Si esa cuenta puede registrar ahora un documento de ese tipo.
    function canIssue(address account, uint8 documentType) external view returns (bool) {
        Organism storage entry = _organisms[organismOf[account]];
        return entry.addedAt != 0 && entry.removedAt == 0 && entry.documentTypes & (1 << documentType) != 0
            && _authorities[entry.authority].removedAt == 0 && _isOpen(entry.keys);
    }

    // --- Interno ---

    function _pending(uint256 id) private view returns (Proposal storage proposal) {
        if (id >= _proposals.length) revert Unknown();
        proposal = _proposals[id];
        if (proposal.status != ProposalStatus.Pending) revert NotPending();
    }

    function _activeAuthority(bytes9 code) private view returns (Authority storage entry) {
        entry = _authorities[code];
        if (entry.acceptedAt == 0) revert Unknown();
        if (entry.removedAt != 0) revert Inactive();
    }

    function _ownOrganism(bytes9 code) private view returns (Organism storage entry) {
        entry = _organisms[code];
        if (entry.addedAt == 0) revert Unknown();
        if (authorityOf[msg.sender] != entry.authority) revert NotAllowed();
        _activeAuthority(entry.authority);
    }

    /// Una cuenta, un papel: así una entidad certificadora no puede emitir documentos con la suya.
    function _checkNew(bytes9 code, string calldata name, address account, uint64 registeredAt) private view {
        if (code == 0 || bytes(name).length == 0 || account == address(0)) revert InvalidData();
        if (registeredAt != 0 || authorityOf[account] != 0 || organismOf[account] != 0) revert AlreadyRegistered();
    }

    function _addAuthorityKey(Authority storage entry, bytes calldata certificate, bytes calldata endorsement) private {
        if (endorsement.length == 0) revert InvalidData();
        _addKey(entry.keys, certificate, endorsement);
    }

    function _addKey(Key[] storage keys, bytes calldata certificate, bytes memory endorsement) private {
        if (certificate.length == 0) revert InvalidData();
        _closeLastKey(keys, Closure.Replaced);
        keys.push(Key(certificate, endorsement, uint64(block.timestamp), 0, Closure.None));
    }

    function _isOpen(Key[] storage keys) private view returns (bool) {
        return keys.length != 0 && keys[keys.length - 1].validUntil == 0;
    }

    function _closeLastKey(Key[] storage keys, Closure closure) private {
        if (!_isOpen(keys)) return;
        Key storage key = keys[keys.length - 1];
        key.validUntil = uint64(block.timestamp);
        key.closure = closure;
    }

    /// También una ya cerrada, si se descubre después: su fin solo puede adelantarse.
    function _revokeKey(Key[] storage keys, uint256 index, uint64 since) private {
        if (index >= keys.length) revert Unknown();
        Key storage key = keys[index];
        uint256 end = key.validUntil == 0 ? block.timestamp : key.validUntil;
        if (since < key.validFrom || since > end) revert InvalidDate();
        key.validUntil = since;
        key.closure = Closure.Revoked;
    }
}
