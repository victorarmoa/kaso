import { describe, expect, it } from '@jest/globals';
import { CedulaParser } from './cedula-parser';

describe('CedulaParser', () => {
    it('extracts expediente with short number and spaces around slash (e.g. "30 / 2016")', () => {
        const parser = new CedulaParser();

        const lines = [
            'TRIBUNAL: JUZGADO FEDERAL DE CORDOBA 3',
            'Expte Nro. 30 / 2016',
            'Caratulado: HEREDIA, JUAN DOMINGO c/ ESTADO NACIONAL',
            'Fecha de emisión de la cédula: 2026-02-10',
            'Sr/a: ANGEL SEBASTIAN YOCCA',
        ];

        const parsed = parser.parse(lines);
        expect(parsed.expediente).toBe('30/2016');
    });

    it('extracts expediente without spaces (e.g. "9865/2020")', () => {
        const parser = new CedulaParser();

        const lines = [
            'TRIBUNAL: CAMARA FEDERAL DE CORDOBA - SALA B',
            'Expte Nro. 9865/2020',
            'Caratulado: PEDROZO, WILSON ROSIER JOSE Y OTRO c/ MINISTERIO DE DEFENSA',
            'Fecha de emisión de la notificación: 2026-02-10',
        ];

        const parsed = parser.parse(lines);
        expect(parsed.expediente).toBe('9865/2020');
    });
});

