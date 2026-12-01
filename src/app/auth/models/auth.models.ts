/**
 * Modelos de autenticación — alineados con admin_ws API.
 * Todas las respuestas siguen el formato: { success, message, data? }
 */

// ===================== Envoltorio genérico =====================

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  errors?: unknown[];
}

/**
 * Un oficio que se puede contratar, tal como lo devuelve `GET /admin/rubros` (público).
 *
 * El **rubro** es lo que el cliente dice tener («heladería»); el **módulo** es el software que
 * se le monta («RESTAURANTE»). La landing pinta el rubro y promete las funciones del módulo.
 */
export interface RubroPublico {
  id_tipo_negocio: number;
  /** Clave en mayúsculas y sin tildes; es lo que se manda al registrarse. */
  nombre: string;
  /** Lo que ve el visitante: 'Salón de belleza'. */
  etiqueta: string;
  icono: string | null;
  color_hex: string | null;
  orden: number;
  id_tipo_modulo: number;
  modulo: string;
}

// ===================== Usuario =====================

export interface UserRol {
  id_rol: number;
  descripcion: string;
}

export interface UserNegocio {
  id_negocio: number;
  nombre: string;
  roles: UserRol[];
  /** ¿Puede operar? Incluye los días de gracia posteriores al vencimiento. */
  plan_activo?: boolean;
  /** Detalle del plan: vencimiento y días de gracia. */
  plan?: EstadoPlan | null;
  /** Lo que incluye el plan (p. ej. `asistente_ia` = WhatsApp). Ausente en sesiones viejas. */
  features?: string[];
}

/**
 * Estado del plan de un negocio, tal como lo calcula `planHelper` en el backend.
 *
 * Un plan vencido no corta el acceso de inmediato: hay 5 días de gracia
 * (`estado: 'GRACIA'`, `activo: true`) en los que el negocio sigue trabajando
 * mientras las apps le avisan cuántos días le quedan para pagar.
 */
export interface EstadoPlan {
  estado: 'ACTIVO' | 'GRACIA' | 'VENCIDO' | 'SIN_PLAN';
  activo: boolean;
  en_gracia: boolean;
  dias_gracia_restantes: number | null;
  fecha_fin: string | null;
  fecha_limite_gracia: string | null;
}

/**
 * Shape del usuario tal como lo devuelve loginDao.getUsuarioLogin()
 * y GET /admin/usuarios/perfil.
 */
export interface User {
  id_usuario: number;
  primer_nombre: string;
  segundo_nombre?: string | null;
  primer_apellido: string;
  segundo_apellido?: string | null;
  email: string;
  num_identificacion?: string | null;
  /** Si el usuario debe cambiar su contraseña en el primer inicio de sesión. */
  debe_cambiar_password?: boolean;
  /** Si no ha aceptado la versión vigente de los Términos y la Política (lo manda el login). */
  aceptacion_legal_pendiente?: boolean;
  /** Negocios a los que pertenece el usuario con sus roles por negocio. */
  negocios: UserNegocio[];
  /** Roles sin negocio (ej. Super Admin). */
  roles_globales: UserRol[];
  /**
   * Cuenta de contador (ADR-034 Enmienda 1): `LIGADO` la creó un negocio, `PROPIO` se registró
   * ella. Con ella es «solo contador» aunque no tenga ningún negocio todavía.
   */
  cuenta_contador?: CuentaContador | null;
}

export interface CuentaContador {
  modo: 'LIGADO' | 'PROPIO';
  tarjeta_profesional?: string | null;
  /** Hoy siempre `false`: la tarjeta es «declarada, no verificada». */
  tp_verificada?: boolean;
}

// ===================== Configuración / Plan =====================

export interface NegocioPlan {
  nombre: string;
  precio: number;
  moneda: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  vigente: boolean;
  dias_restantes: number | null;
}

export interface NegocioPlanInfo {
  id_negocio: number;
  nombre: string;
  nit: string | null;
  email_contacto: string | null;
  telefono: string | null;
  plan: NegocioPlan | null;
}

export interface UpdatePerfilRequest {
  primer_nombre: string;
  segundo_nombre?: string | null;
  primer_apellido: string;
  segundo_apellido?: string | null;
  num_identificacion: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

// ===================== Login =====================

/** POST /admin/auth/login */
export interface LoginRequest {
  num_identificacion: string;
  password: string;
}

export interface LoginData {
  token: string;
  usuario: User;
}

export type LoginResponse = ApiResponse<LoginData>;

// ===================== Register =====================

/** POST /admin/usuarios (ruta protegida — requiere token de admin) */
export interface RegisterRequest {
  primer_nombre: string;
  segundo_nombre?: string;
  primer_apellido: string;
  segundo_apellido?: string;
  num_identificacion: string;
  telefono?: string;
  /** Opcional: el login va por identificación. */
  email?: string;
  password: string;
  fecha_nacimiento?: string;
  id_negocio?: number;
}

export interface RegisterData {
  id_usuario: number;
}

export type RegisterResponse = ApiResponse<RegisterData>;

// ===================== Profile =====================

/** GET /admin/usuarios/perfil */
export type ProfileResponse = ApiResponse<User>;

// ===================== Forgot / Reset Password (OTP) =====================

/** POST /admin/auth/forgot-password
 *  Solicita el envío de un código OTP de 6 dígitos al email registrado. */
export interface ForgotPasswordRequest {
  email: string;
}

export type ForgotPasswordResponse = ApiResponse;

/** POST /admin/auth/reset-password
 *  Verifica el OTP y actualiza la contraseña. */
export interface ResetPasswordRequest {
  email: string;
  code: string; // 6 dígitos
  newPassword: string;
}

export type ResetPasswordResponse = ApiResponse;

/** Verificación de OTP (paso 1 del flujo de reset-password) */
export interface VerifyOtpRequest {
  email: string;
  code: string;
}
export type VerifyOtpResponse = ApiResponse;

export type ApiOkResponse = ApiResponse;

// ===================== Check Email =====================

export interface CheckEmailResponse {
  available: boolean;
}

// ===================== Registro Trial =====================

/** POST /admin/auth/registro/enviar-codigo */
export interface TrialEnviarCodigoRequest {
  email: string;
  nombre_completo: string;
  num_identificacion: string;
  tipo_negocio: string;
  nombre_negocio: string;
}

/** POST /admin/auth/registro/prueba/verificar */
export interface TrialVerificarRequest {
  email: string;
  code: string;
  /** Token de Cloudflare Turnstile; ausente si el CAPTCHA está apagado. */
  captcha_token?: string;
}

export interface TrialVerificarData {
  nombre: string;
  numIdentificacion: string;
  /** Contraseña temporal generada (desde 2026-11-12 ya no es la cédula). */
  passwordTemporal?: string;
}

export type TrialEnviarCodigoResponse = ApiResponse;
export type TrialVerificarResponse = ApiResponse<TrialVerificarData>;
