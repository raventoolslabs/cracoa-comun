// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;

import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {TrustRegistry} from "./TrustRegistry.sol";

/// ERC-5192: un token que no se puede transferir.
interface IERC5192 {
    event Locked(uint256 tokenId);
    event Unlocked(uint256 tokenId);

    function locked(uint256 tokenId) external view returns (bool);
}

/// Un NFT por documento, del organismo que lo emite y nunca de la persona. De un documento con datos personales solo
/// queda la raíz de su árbol: ni el CSV, ni el hash del PDF, ni de qué es el certificado.
contract DocumentRegistry is ERC721, IERC5192 {
    enum Status {
        Unknown,
        Active,
        Revoked,
        Expired
    }

    struct Entry {
        // Los 30 caracteres del identificador ENI, que salen del CSV (@comun/core/csv).
        bytes30 documentId;
        uint8 documentType;
        // YYYYMMDD: el NFT solo dice el día.
        uint32 capturedOn;
        // 0, si no caduca.
        uint64 expiresAt;
        bytes32 root;
    }

    struct Document {
        bytes9 organism;
        uint8 documentType;
        uint32 capturedOn;
        uint64 registeredAt;
        uint64 expiresAt;
        uint64 revokedAt;
        // La raíz del árbol de datos o, en un documento público, el SHA-256 del PDF.
        bytes32 contentHash;
        // Solo en los públicos.
        string csv;
        string url;
    }

    uint8 public constant PUBLICATION = 8;

    TrustRegistry public immutable TRUST;
    /// El único organismo que puede registrar documentos públicos.
    bytes9 public immutable BULLETIN;

    mapping(uint256 tokenId => Document) private _documents;

    event DocumentRevoked(uint256 indexed tokenId);

    error NotAllowed();
    error NotTransferable();
    error AlreadyRegistered();
    error AlreadyRevoked();
    error InvalidData();

    constructor(TrustRegistry trust, bytes9 bulletin) ERC721("Cracoa Comun (PRUEBA, SIN VALIDEZ LEGAL)", "COMUN") {
        if (address(trust) == address(0) || bulletin == 0) revert InvalidData();
        TRUST = trust;
        BULLETIN = bulletin;
    }

    // --- Escritura: solo la cuenta del organismo ---

    /// Por lotes, para que la hora del registro no señale a nadie.
    function registerBatch(Entry[] calldata entries) external {
        for (uint256 i; i < entries.length; i++) {
            Entry calldata entry = entries[i];
            _checkDocumentId(entry.documentId);
            _register(entry.documentId, entry.documentType, entry.capturedOn, entry.expiresAt, entry.root, "", "");
        }
    }

    /// Un anuncio del boletín: no tiene datos personales, así que lleva el CSV, el hash del PDF y el enlace.
    function registerPublic(string calldata csv, uint32 capturedOn, bytes32 pdfHash, string calldata url)
        external
        returns (uint256 tokenId)
    {
        if (TRUST.organismOf(msg.sender) != BULLETIN) revert NotAllowed();
        if (bytes(csv).length != 28 || bytes(url).length == 0) revert InvalidData();
        for (uint256 i; i < 28; i++) {
            if (!_isBase32(bytes(csv)[i])) revert InvalidData();
        }
        return _register(documentIdOf(csv), PUBLICATION, capturedOn, 0, pdfHash, csv, url);
    }

    /// Cambia su estado, no lo borra. El motivo no se publica.
    function revoke(uint256 tokenId) external {
        if (_requireOwned(tokenId) != msg.sender) revert NotAllowed();
        Document storage document = _documents[tokenId];
        if (document.revokedAt != 0) revert AlreadyRevoked();
        document.revokedAt = uint64(block.timestamp);
        emit DocumentRevoked(tokenId);
    }

    // --- Lectura, sin permiso ---

    /// El token es el propio identificador del documento.
    function tokenIdOf(bytes30 documentId) public pure returns (uint256) {
        return uint240(documentId);
    }

    // Igual que en @comun/core/csv.
    function documentIdOf(string memory csv) public pure returns (bytes30) {
        bytes32 hash = sha256(abi.encodePacked("cracoa-comun:document-id:v1:", csv));
        bytes memory alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
        uint240 id;
        for (uint256 i; i < 30; i++) {
            id = (id << 8) | uint8(alphabet[uint8(hash[i]) & 31]);
        }
        return bytes30(id);
    }

    function getDocument(uint256 tokenId) external view returns (Document memory) {
        _requireOwned(tokenId);
        return _documents[tokenId];
    }

    function statusOf(uint256 tokenId) public view returns (Status) {
        Document storage document = _documents[tokenId];
        if (document.registeredAt == 0) return Status.Unknown;
        if (document.revokedAt != 0) return Status.Revoked;
        if (document.expiresAt != 0 && block.timestamp >= document.expiresAt) return Status.Expired;
        return Status.Active;
    }

    function locked(uint256 tokenId) external view returns (bool) {
        _requireOwned(tokenId);
        return true;
    }

    /// Los metadatos de la Norma Técnica de Interoperabilidad de Documento Electrónico, con sus nombres.
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        string memory json = string.concat(
            '{"name":"',
            _eniIdentifier(tokenId),
            unicode'","description":"PRUEBA, SIN VALIDEZ LEGAL. Documento simulado de Cracoa Común.","eni":',
            _eniMetadata(tokenId),
            ',"complementarios":',
            _extraMetadata(tokenId),
            "}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    function supportsInterface(bytes4 interfaceId) public view override returns (bool) {
        return interfaceId == type(IERC5192).interfaceId || super.supportsInterface(interfaceId);
    }

    // --- No transferible ---

    function approve(address, uint256) public pure override {
        revert NotTransferable();
    }

    function setApprovalForAll(address, bool) public pure override {
        revert NotTransferable();
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = super._update(to, tokenId, auth);
        if (from != address(0)) revert NotTransferable();
    }

    // --- Interno ---

    function _register(
        bytes30 documentId,
        uint8 documentType,
        uint32 capturedOn,
        uint64 expiresAt,
        bytes32 contentHash,
        string memory csv,
        string memory url
    ) private returns (uint256 tokenId) {
        if (!TRUST.canIssue(msg.sender, documentType)) revert NotAllowed();
        if (contentHash == 0 || !_isDate(capturedOn) || (expiresAt != 0 && expiresAt <= block.timestamp)) {
            revert InvalidData();
        }
        tokenId = tokenIdOf(documentId);
        if (_documents[tokenId].registeredAt != 0) revert AlreadyRegistered();
        _mint(msg.sender, tokenId);
        _documents[tokenId] = Document({
            organism: TRUST.organismOf(msg.sender),
            documentType: documentType,
            capturedOn: capturedOn,
            registeredAt: uint64(block.timestamp),
            expiresAt: expiresAt,
            revokedAt: 0,
            contentHash: contentHash,
            csv: csv,
            url: url
        });
        emit Locked(tokenId);
    }

    /// Solo caracteres del CSV: impide que por error acabe aquí un nombre o un DNI con su formato.
    function _checkDocumentId(bytes30 documentId) private pure {
        for (uint256 i; i < 30; i++) {
            if (!_isBase32(documentId[i])) revert InvalidData();
        }
    }

    function _isBase32(bytes1 char) private pure returns (bool) {
        if (char >= "0" && char <= "9") return true;
        return char >= "A" && char <= "Z" && char != "I" && char != "L" && char != "O" && char != "U";
    }

    function _isDate(uint32 date) private pure returns (bool) {
        uint256 month = (date / 100) % 100;
        uint256 day = date % 100;
        return date >= 2000_01_01 && date <= 9999_12_31 && month >= 1 && month <= 12 && day >= 1 && day <= 31;
    }

    function _eniIdentifier(uint256 tokenId) private view returns (string memory) {
        Document storage document = _documents[tokenId];
        return string.concat(
            "ES_",
            string(abi.encodePacked(document.organism)),
            "_",
            Strings.toString(document.capturedOn / 10_000),
            "_",
            string(abi.encodePacked(bytes30(uint240(tokenId))))
        );
    }

    function _eniMetadata(uint256 tokenId) private view returns (string memory) {
        Document storage document = _documents[tokenId];
        string memory head = string.concat(
            '{"VersionNTI":"http://administracionelectronica.gob.es/ENI/XSD/v1.0/documento-e","Identificador":"',
            _eniIdentifier(tokenId),
            '","Organo":"',
            string(abi.encodePacked(document.organism)),
            '","FechaCaptura":"',
            _isoDate(document.capturedOn)
        );
        return string.concat(
            head,
            '","OrigenCiudadanoAdministracion":"1","EstadoElaboracion":"EE01","NombreFormato":"PDF","TipoDocumental":"TD',
            _twoDigits(document.documentType),
            '","TipoFirma":"TF01"',
            bytes(document.csv).length == 0 ? "" : string.concat(',"CSV":"', document.csv, '"'),
            // Ficticia, como el organismo que la aprobaría.
            unicode',"DefinicionGeneracionCSV":"Norma simulada de Cracoa Común, sin validez legal"}'
        );
    }

    function _extraMetadata(uint256 tokenId) private view returns (string memory) {
        Document storage document = _documents[tokenId];
        bool isPublic = bytes(document.csv).length != 0;
        string[4] memory names = ["desconocido", "vigente", "revocado", "caducado"];
        return string.concat(
            '{"Estado":"',
            names[uint8(statusOf(tokenId))],
            '","Caducidad":',
            document.expiresAt == 0 ? "null" : Strings.toString(document.expiresAt),
            ',"AlgoritmoFirma":"ML-DSA-65","',
            isPublic ? "HashPDF" : "RaizDatos",
            '":"',
            Strings.toHexString(uint256(document.contentHash), 32),
            isPublic ? string.concat('","Enlace":"', Strings.escapeJSON(document.url)) : "",
            '"}'
        );
    }

    function _isoDate(uint32 date) private pure returns (string memory) {
        return string.concat(
            Strings.toString(date / 10_000), "-", _twoDigits((date / 100) % 100), "-", _twoDigits(date % 100)
        );
    }

    function _twoDigits(uint256 value) private pure returns (string memory) {
        return string.concat(value < 10 ? "0" : "", Strings.toString(value));
    }
}
