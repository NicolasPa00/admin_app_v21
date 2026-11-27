/** Modelos del panel de juegos (`/juego/admin/*` en admin_ws). Fechas en hora de Bogotá. */

export interface CampanaAdmin {
  id_campana: number;
  id_juego: number;
  nombre: string;
  desde: string;
  hasta: string;
  premios: string | null;
  estado: 'A' | 'I';
  en_curso: boolean;
  jugadores: number;
  partidas: number;
  por_revisar: number;
  aliados: number;
}

export interface JuegoAdmin {
  id_juego: number;
  clave: string;
  nombre: string;
  estado: 'A' | 'I';
  campanas: CampanaAdmin[];
}

export interface CampanaForm {
  id_juego: number;
  nombre: string;
  /** `YYYY-MM-DDTHH:mm` (hora de Bogotá, como un `<input type="datetime-local">`). */
  desde: string;
  hasta: string;
  premios: string | null;
  estado: 'A' | 'I';
}

export interface AliadoCampana {
  id_negocio: number;
  nombre: string;
  /** Papel en el juego: `valla`, `meta`, `camisetas`, `almuerzo`… lo interpreta cada juego. */
  rol: string;
  texto: string | null;
  orden?: number;
  estado_negocio?: string;
}

export interface NegocioAliable {
  id_negocio: number;
  nombre: string;
  estado: string;
}

export interface TopFila {
  posicion: number;
  id_partida: string;
  id_jugador: number;
  apodo: string;
  puntaje: number;
  duracion_ms: number;
  fin: string;
  completo: boolean;
  revisar: boolean;
  correo: string;
  nombre_google: string | null;
  celular: string | null;
  estado_jugador: 'A' | 'B';
  jugador_desde: string;
  partidas: number;
  invalidas: number;
}

export interface LineaDesglose {
  id: string;
  etiqueta?: string;
  puntos?: number;
  [k: string]: unknown;
}

export interface PartidaDetalle {
  id_partida: string;
  id_jugador: number;
  id_campana: number | null;
  inicio: string;
  fin: string | null;
  estado: 'en_curso' | 'terminada' | 'invalida' | 'expirada';
  completo: boolean;
  duracion_ms: number | null;
  duracion_cliente_ms: number | null;
  puntaje: number;
  desglose: LineaDesglose[] | null;
  motivo_invalida: string | null;
  revisar: boolean;
  version_reglas: number | null;
  apodo: string;
  correo: string;
  estado_jugador: 'A' | 'B';
  clave: string;
  eventos: { t: number; tipo: string }[];
  muestras: number;
  /** El recorrido dibujado por el backend (`app_juego_api/puntaje/visor.js`). */
  svg: string | null;
}
