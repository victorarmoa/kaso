import { CaseData, Notification } from "./types"

export const mockCases: CaseData[] = [
    {
        id: "1",
        expediente: "EXP-2024-001",
        caratula: "Gomez c/ Perez s/ Daños",
        juzgado: "Civil 1",
        estado: "EN_GESTION",
        urgencia: "VENCIDO",
        asignado: "Dra. Martinez",
        lastUpdate: "Hace 2 horas",
        proximoPlazo: "2024-02-10"
    },
    {
        id: "2",
        expediente: "EXP-2024-002",
        caratula: "Banco SA c/ Lopez s/ Ejecutivo",
        juzgado: "Comercial 5",
        estado: "INGRESADO",
        urgencia: "HOY",
        lastUpdate: "Hace 30 min",
        proximoPlazo: "2024-02-12"
    },
    {
        id: "3",
        expediente: "EXP-2024-003",
        caratula: "Martinez s/ Sucesion",
        juzgado: "Familia 2",
        estado: "EN_REVISION",
        urgencia: "NORMAL",
        asignado: "Dr. Ruiz",
        lastUpdate: "Ayer"
    },
    {
        id: "4",
        expediente: "EXP-2024-004",
        caratula: "Sindicato c/ Empresa X s/ Amparo",
        juzgado: "Laboral 3",
        estado: "EN_GESTION",
        urgencia: "PROXIMOS_7",
        asignado: "Dra. Martinez",
        lastUpdate: "Hace 5 horas",
        proximoPlazo: "2024-02-18"
    },
    {
        id: "5",
        expediente: "EXP-2024-005",
        caratula: "Rodriguez c/ Inmobiliaria s/ Daños y Perjuicios",
        juzgado: "Civil 3",
        estado: "EN_REVISION",
        urgencia: "MANANA",
        asignado: "Dr. Ruiz",
        lastUpdate: "Hace 1 día",
        proximoPlazo: "2024-02-13"
    },
    {
        id: "6",
        expediente: "EXP-2024-006",
        caratula: "Fernandez s/ Cobro de Pesos",
        juzgado: "Civil 7",
        estado: "INGRESADO",
        urgencia: "MANANA",
        lastUpdate: "Hace 3 horas",
        proximoPlazo: "2024-02-13"
    },
    {
        id: "7",
        expediente: "EXP-2024-007",
        caratula: "Constructora ABC c/ Municipalidad s/ Contencioso Administrativo",
        juzgado: "Contencioso Administrativo 1",
        estado: "EN_GESTION",
        urgencia: "NORMAL",
        asignado: "Dra. Martinez",
        lastUpdate: "Hace 2 días"
    },
    {
        id: "8",
        expediente: "EXP-2024-008",
        caratula: "Asociación Civil s/ Personería Jurídica",
        juzgado: "Civil 4",
        estado: "EN_REVISION",
        urgencia: "NORMAL",
        lastUpdate: "Hace 1 semana"
    }
]

export const mockNotifications: Notification[] = [
    {
        id: "1",
        type: "vencimiento",
        title: "Vencimiento HOY",
        message: "El expediente Gomez c/ Perez vence hoy a las 10:00",
        date: "Hace 1 hora",
        leida: false,
        caseId: "1"
    },
    {
        id: "2",
        type: "movimiento",
        title: "Nuevo movimiento",
        message: "Despacho simple en Banco SA c/ Lopez",
        date: "Hace 2 horas",
        leida: false,
        caseId: "2"
    }
]
