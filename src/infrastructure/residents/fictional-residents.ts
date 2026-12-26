import type { Residents } from '../../app/ports/residents.port.js';
import type { Resident } from '../../domain/entities/certificate.js';

// Personas inventadas, con números de DNI y NIE de prueba.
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

export class FictionalResidents implements Residents {
    list = async () => RESIDENTS;
    find = async (idNumber: string) => RESIDENTS.find((resident) => resident.idNumber === idNumber) ?? null;
}
