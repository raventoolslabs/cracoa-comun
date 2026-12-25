import { DOCUMENT_REGISTRY, TRUST_REGISTRY } from '@comun/core/contracts';
import { ValidationError } from '../../../domain/errors.js';
import { CallResult, Chain, Hex } from '../../ports/chain.port.js';

const READABLE = [TRUST_REGISTRY, DOCUMENT_REGISTRY];
// La mayor consulta de verdad son unos cientos de bytes.
const MAX_DATA_LENGTH = 2048;

/** Lo que cualquiera puede preguntar a la red, sin sesión: consultas a los dos contratos y nada más. */
export class ReadContractHandler {
    constructor(private readonly chain: Chain) {}

    async execute(to: string, data: string): Promise<CallResult> {
        const contract = READABLE.find((address) => address === to.toLowerCase());
        if (!contract) throw new ValidationError('Only the two registries can be read');
        if (data.length > MAX_DATA_LENGTH || !/^0x([0-9a-f]{2})*$/i.test(data)) {
            throw new ValidationError('Invalid call data');
        }
        return this.chain.call(contract as Hex, data as Hex);
    }
}
