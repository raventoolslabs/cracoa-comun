export interface ResidenceProver {
    /** De la entrada (residenceWitness) a la prueba. Tarda segundos y usa todos los núcleos: de una en una. */
    prove(witness: Uint8Array): Promise<Uint8Array>;
}
