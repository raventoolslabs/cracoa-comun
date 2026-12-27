import type { Residents } from '../../app/ports/residents.port.js';
import type { Person, Resident } from '../../domain/entities/certificate.js';

// Personas inventadas, con números de DNI y NIE de prueba. Cada una sirve para probar un caso.
const RESIDENTS: Resident[] = [
    {
        idNumber: '99999999R',
        name: 'Ana García López',
        address: 'Calle Mayor 1, 3.º B',
        registeredSince: '20210315',
        household: 2,
    },
    {
        idNumber: 'X0000000T',
        name: 'Omar Benali',
        address: 'Calle de Alcalá 200, 5.º A',
        // Lleva menos de 3 años: de alguien no tiene que constar.
        registeredSince: '20250901',
        household: 4,
    },
    {
        idNumber: '00000000T',
        name: 'Luis Pérez Sanz',
        address: 'Paseo de Extremadura 45, bajo',
        registeredSince: '19980612',
        household: 1,
    },
    {
        // El certificado de pruebas del kit de Cl@ve: con él se entra en su entorno de pruebas.
        idNumber: '99999972C',
        name: 'Carmen Prueba Ruiz',
        address: 'Calle de Bravo Murillo 12, 1.º C',
        registeredSince: '20190204',
        household: 3,
    },
];

// Lo que dice el padrón de los demás. De una persona real solo son suyos el nombre y el DNI o NIE.
const ANYONE = { address: 'Calle Inventada 1 (dato de prueba)', registeredSince: '20200101', household: 1 };

/** Un padrón inventado en el que está todo el mundo. */
export class FictionalResidents implements Residents {
    find = async (person: Person): Promise<Resident> =>
        RESIDENTS.find(({ idNumber }) => idNumber === person.idNumber) ?? { ...person, ...ANYONE };
}
