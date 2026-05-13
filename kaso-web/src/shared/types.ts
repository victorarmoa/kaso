export type CaseStatus = "INGRESADO" | "EN_REVISION" | "EN_GESTION" | "CERRADO"
export type UrgencyLevel = "VENCIDO" | "HOY" | "MANANA" | "PROXIMOS_7" | "NORMAL"

export interface CaseData {
    id: string
    expediente: string
    caratula: string
    juzgado: string
    estado: CaseStatus
    urgencia: UrgencyLevel
    asignado?: string
    lastUpdate: string
    proximoPlazo?: string  // ISO date string YYYY-MM-DD
    fechaIngreso?: string
    ultimaActualizacion?: string
    datosExtraidos?: Array<{
        campo: string
        valor: string
        confirmado: boolean
    }>
    extractionError?: string
    extractedSchemaVersion?: string
    plazos?: Array<{
        id: string
        tipo: string
        fecha: string
        descripcion: string
        evidencia?: string
    }>
    historial?: Array<{
        accion: string
        fecha: string
        usuario: string
    }>
}

export interface Notification {
    id: string
    type: "vencimiento" | "movimiento" | "asignacion"
    title: string
    message: string
    date: string
    leida: boolean
    caseId?: string
}
