import { Injectable, signal, computed, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, of, tap, map, catchError, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { esSoloContador, esSuperAdmin } from '../models/roles';
import { RUTA_SELECTOR, esRutaInterna } from './entrada';

/** Destino pedido por un enlace `/cuenta/...` antes del login (ver `destinoTrasEntrar`). */
const CLAVE_DESTINO_PENDIENTE = 'escalapp_cuenta_destino';
import {
  ApiResponse,
  RubroPublico,
  User,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  ResetPasswordRequest,
  ResetPasswordResponse,
  VerifyOtpRequest,
  VerifyOtpResponse,
  ApiOkResponse,
  ProfileResponse,
  CheckEmailResponse,
  UpdatePerfilRequest,
  ChangePasswordRequest,
  NegocioPlanInfo,
  TrialEnviarCodigoRequest,
  TrialEnviarCodigoResponse,
  TrialVerificarRequest,
  TrialVerificarResponse,
  UserNegocio,
} from '../models/auth.models';

/**
 * AuthService — gestiona autenticación, tokens y estado del usuario.
 *
 * SEGURIDAD:
 * - accessToken se almacena SOLO en memoria (signal privado).
 *   Nunca se guarda en localStorage por defecto.
 * - refreshToken se gestiona preferiblemente vía cookie HttpOnly
 *   (withCredentials: true en cada petición).
 *
 * ALTERNATIVA (si el backend no puede setear cookies HttpOnly):
 *   Ver README — se puede guardar refreshToken en localStorage,
 *   pero esto reduce la seguridad frente a XSS.
 */

/**
 * El `id_usuario` que lleva dentro un JWT, o `null` si no se puede leer.
 *
 * **No valida la firma y no hace falta:** quien valida es el backend en cada petición. Esto solo
 * contesta «¿este token y estos datos guardados son de la misma persona?». Un token manipulado
 * daría un `id_usuario` falso, pero con él no se consigue nada: el servidor lo rechaza igual.
 * Lo que se evita es un desajuste accidental, no un ataque.
 */
function idUsuarioDelToken(token: string): number | null {
  try {
    const cuerpo = token.split('.')[1];
    if (!cuerpo) return null;
    const base64 = cuerpo.replace(/-/g, '+').replace(/_/g, '/');
    const relleno = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const id = JSON.parse(atob(relleno))?.id_usuario;
    return typeof id === 'number' ? id : null;
  } catch {
    return null;
  }
}

/** ¿Los datos de usuario guardados pertenecen al token guardado? */
function metaCorrespondeAlToken(user: User, token: string): boolean {
  const idDelToken = idUsuarioDelToken(token);
  // Token ilegible: no se puede afirmar que correspondan, así que no se restaura.
  if (idDelToken === null) return false;
  return Number(user?.id_usuario) === idDelToken;
}

/**
 * Marca de «acaba de iniciar sesión» (sessionStorage). La lee y la borra el Inicio: con ella, un
 * ADMINISTRADOR que solo tiene UN restaurante entra directo a él, sin pasar por «Mis negocios».
 */
export const SALTO_TRAS_LOGIN = 'escalapp_salto_tras_login';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);

  /** URL base del API desde environment. */
  private readonly API = environment.apiUrl;

  // ===================== Estado reactivo =====================

  /** Usuario autenticado actual. */
  readonly currentUser = signal<User | null>(null);

  /** Access token en memoria (NUNCA en localStorage por defecto). */
  private readonly _accessToken = signal<string | null>(null);

  /** Derivado: ¿hay sesión activa? */
  readonly isAuthenticated = computed(
    () => !!this._accessToken() && !!this.currentUser(),
  );

  /** ¿La sesión actual es una impersonación de super admin? */
  private readonly _impersonating = signal(false);
  readonly isImpersonating = this._impersonating.asReadonly();

  /**
   * El negocio del usuario cuyo plan venció y está gastando los días de gracia.
   *
   * Si tiene varios, manda el más urgente (al que le quedan menos días). Vale
   * `null` cuando ninguno está en esa situación —y siempre para el super admin,
   * que no tiene negocios propios.
   */
  readonly negocioEnGracia = computed<UserNegocio | null>(() => {
    const negocios = (this.currentUser()?.negocios ?? []).filter(
      (n) => n.plan?.en_gracia === true,
    );
    if (negocios.length === 0) return null;

    return negocios.reduce((masUrgente, n) =>
      (n.plan?.dias_gracia_restantes ?? 99) < (masUrgente.plan?.dias_gracia_restantes ?? 99)
        ? n
        : masUrgente,
    );
  });

  /** Días de gracia que le quedan al negocio más urgente (0 si no aplica). */
  readonly diasGraciaPlan = computed(
    () => this.negocioEnGracia()?.plan?.dias_gracia_restantes ?? 0,
  );

  // ===================== Init =====================

  constructor() {
    // Restaura la sesión desde localStorage al recargar la página.
    if (isPlatformBrowser(this.platformId)) {
      const token = localStorage.getItem('app_token');
      const metaRaw = localStorage.getItem('app_user_meta');
      if (token && metaRaw) {
        try {
          const user: User = JSON.parse(metaRaw);

          // El usuario guardado tiene que ser el DEL token guardado.
          //
          // `negocio_app` se sirve del mismo origen (escalapp.cloud/admin y /restaurante) y
          // guarda su token bajo esta misma clave `app_token`. Entrar a la app de restaurante
          // y volver aquí dejaba el token de una persona junto a los datos guardados de otra, y
          // la consola arrancaba enseñando una identidad que no correspondía al token con el
          // que iba a hablar con el backend. El caso simétrico en `negocio_app` dejó 1.705
          // peticiones al negocio equivocado en la auditoría (módulo `authz`, 2026-10-04).
          //
          // Ante la duda se descarta, no se conserva: el backend es la fuente de verdad y
          // volver a preguntarle cuesta una petición.
          if (!metaCorrespondeAlToken(user, token)) {
            localStorage.removeItem('app_user_meta');
            this.limpiarImpersonacion();
            return;
          }

          this._accessToken.set(token);
          this.currentUser.set(user);
          this._impersonating.set(!!localStorage.getItem('admin_token'));
        } catch {
          localStorage.removeItem('app_token');
          localStorage.removeItem('app_user_meta');
          this.limpiarImpersonacion();
        }
      } else {
        // Sin sesión no puede haber impersonación: una sesión de super admin guardada aquí es un
        // resto de otra que se cerró por fuera y haría aparecer el aviso en el próximo login.
        this.limpiarImpersonacion();
      }
    }
  }

  // ===================== Métodos públicos =====================

  /** Lectura del token para el interceptor (solo lectura). */
  getAccessToken(): string | null {
    return this._accessToken();
  }

  /**
   * Inicia sesión con email y contraseña.
   * Almacena accessToken en memoria, setea currentUser y navega a /dashboard.
   *
   * POST /api/v1/auth/login
   */
  login(request: LoginRequest): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${this.API}/auth/login`, request)
      .pipe(
        tap((res) => {
          if (res.data) {
            // Un login es una sesión nueva: no puede heredar la impersonación de otra. La sesión de
            // super admin guardada se queda huérfana cuando se sale por fuera de esta app (p. ej.
            // desde la del negocio, que vive en otro origen y no ve este localStorage), y sin
            // esta limpieza el aviso «Estás usando el sistema como…» reaparecía al volver a entrar.
            this.limpiarImpersonacion();
            this._accessToken.set(res.data.token);
            this.currentUser.set(res.data.usuario);
            if (isPlatformBrowser(this.platformId)) {
              localStorage.setItem('app_token', res.data.token);
            }
            this.persistUserMeta(res.data.usuario);
            // Recién entrado: el Inicio puede saltar solo a su restaurante (2026-12-15). Solo
            // tras un login, para que volver a la consola desde el negocio no rebote.
            try {
              sessionStorage.setItem(SALTO_TRAS_LOGIN, '1');
            } catch {
              /* sin almacenamiento: se queda en el Inicio, como antes */
            }
            this.router.navigate([this.destinoTrasEntrar()]);
          }
        }),
      );
  }

  /**
   * Canjea un código de acceso de un solo uso por la sesión del admin_app.
   *
   * Es la vuelta del viaje que hace `entrarAlNegocio()` del dashboard: la app vertical pide su
   * código a `/{modulo}/auth/generar-codigo` y trae aquí a `/auth/callback?code=…`. El token que
   * devuelve el backend es el MISMO JWT con el que se entró al negocio, así que volver no
   * renueva ni duplica la sesión: la recupera.
   *
   * No navega: de eso se encarga el componente del callback, que también tiene que poder
   * enseñar el error si el código llegó tarde (caduca a los 30 s).
   */
  canjearCodigo(code: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${this.API}/auth/canjear-codigo`, { code })
      .pipe(
        tap((res) => {
          if (!res.data) return;
          // Volver del negocio es una sesión propia, no una impersonación heredada.
          this.limpiarImpersonacion();
          this._accessToken.set(res.data.token);
          this.currentUser.set(res.data.usuario);
          if (isPlatformBrowser(this.platformId)) {
            localStorage.setItem('app_token', res.data.token);
          }
          this.persistUserMeta(res.data.usuario);
        }),
      );
  }

  /** Olvida la sesión de super admin guardada por una impersonación y apaga el aviso. */
  private limpiarImpersonacion(): void {
    this._impersonating.set(false);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_user_meta');
    }
  }

  /**
   * Registra un nuevo usuario.
   *
   * POST /api/v1/auth/register
   */
  /**
   * Crea un nuevo usuario.
   * POST /admin/usuarios — ruta protegida; el interceptor adjunta el token.
   */
  register(request: RegisterRequest): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(`${this.API}/usuarios`, request);
  }

  /**
   * Impersonación de super admin: obtiene un token de sesión de otro usuario
   * y cambia la sesión actual a la de ese usuario. La sesión de super admin
   * se guarda aparte para poder volver con `stopImpersonation()`.
   *
   * POST /admin/auth/impersonar  (protegido: solo SUPER ADMINISTRADOR)
   */
  impersonate(idUsuario: number): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${this.API}/auth/impersonar`, { id_usuario: idUsuario })
      .pipe(
        tap((res) => {
          if (res.data) {
            if (isPlatformBrowser(this.platformId) && !this._impersonating()) {
              // Preserva la sesión de super admin para poder regresar.
              const adminToken = localStorage.getItem('app_token');
              const adminMeta = localStorage.getItem('app_user_meta');
              if (adminToken) localStorage.setItem('admin_token', adminToken);
              if (adminMeta) localStorage.setItem('admin_user_meta', adminMeta);
            }
            this._accessToken.set(res.data.token);
            this.currentUser.set(res.data.usuario);
            if (isPlatformBrowser(this.platformId)) {
              localStorage.setItem('app_token', res.data.token);
            }
            this.persistUserMeta(res.data.usuario);
            this._impersonating.set(true);
            this.router.navigate(['/admin/dashboard']);
          }
        }),
      );
  }

  /**
   * El backend contestó 401 a la sesión actual.
   *
   * Entrando como otro usuario, lo que vence es esa sesión (8 h; antes 1 h) y no la del super
   * admin, que sigue guardada y vigente: se vuelve a ella. Antes se cerraba todo —también la
   * cuenta propia— y había que escribir la contraseña cada hora vigilando a un cliente (Zona
   * Burger, 2026-10-16). Devuelve qué pasó, para que quien llama avise.
   */
  sesionVencida(): 'volvio' | 'cerro' {
    if (
      isPlatformBrowser(this.platformId) &&
      this._impersonating() &&
      localStorage.getItem('admin_token') &&
      localStorage.getItem('admin_user_meta')
    ) {
      this.stopImpersonation();
      return 'volvio';
    }
    this.logout();
    return 'cerro';
  }

  /**
   * Termina la impersonación y restaura la sesión de super admin guardada.
   */
  stopImpersonation(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const adminToken = localStorage.getItem('admin_token');
    const adminMeta = localStorage.getItem('admin_user_meta');
    if (adminToken && adminMeta) {
      localStorage.setItem('app_token', adminToken);
      localStorage.setItem('app_user_meta', adminMeta);
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_user_meta');
      try {
        this._accessToken.set(adminToken);
        this.currentUser.set(JSON.parse(adminMeta) as User);
        this._impersonating.set(false);
        this.router.navigate(['/admin/dashboard']);
        return;
      } catch {
        /* cae a logout si la metadata está corrupta */
      }
    }
    this.logout();
  }

  /**
   * Cierra sesión: limpia estado y redirige a login.
   */
  logout(): void {
    this._accessToken.set(null);
    this.currentUser.set(null);
    this._impersonating.set(false);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem('app_token');
      localStorage.removeItem('app_user_meta');
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_user_meta');
    }
    this.router.navigate(['/login']);
  }

  /**
   * Solicita el envío de un código OTP de 6 dígitos al email registrado.
   * Siempre devuelve 200 (anti-enumeración).
   *
   * POST /admin/auth/forgot-password
   */
  requestForgotPassword(email: string): Observable<ForgotPasswordResponse> {
    const body: ForgotPasswordRequest = { email };
    return this.http.post<ForgotPasswordResponse>(
      `${this.API}/auth/forgot-password`,
      body,
    );
  }

  /**
   * Verifica el código OTP y actualiza la contraseña.
   *
   * POST /admin/auth/reset-password
   */
  resetPassword(
    email: string,
    code: string,
    newPassword: string,
  ): Observable<ResetPasswordResponse> {
    const body: ResetPasswordRequest = { email, code, newPassword };
    return this.http.post<ResetPasswordResponse>(
      `${this.API}/auth/reset-password`,
      body,
    );
  }

  /**
   * Verifica el OTP sin consumirlo ni cambiar la contraseña (paso 1 del reset).
   * POST /admin/auth/verify-otp
   */
  verifyOtp(email: string, code: string): Observable<VerifyOtpResponse> {
    const body: VerifyOtpRequest = { email, code };
    return this.http.post<VerifyOtpResponse>(`${this.API}/auth/verify-otp`, body);
  }

  /**
   * Carga el perfil del usuario autenticado.
   * GET /admin/usuarios/perfil
   */
  loadProfile(): Observable<User> {
    return this.http
      .get<ProfileResponse>(`${this.API}/usuarios/perfil`)
      .pipe(
        map((res) => res.data!),
        tap((user) => this.currentUser.set(user)),
      );
  }

  /**
   * Recarga el perfil y lo guarda en la sesión: el estado del plan de cada negocio (lo que
   * alimenta el aviso de plan vencido) se actualiza sin cerrar sesión. Lo usa la conciliación de
   * pagos cuando confirma uno.
   */
  refrescarSesion(): Observable<User> {
    return this.loadProfile().pipe(tap((user) => this.persistUserMeta(user)));
  }

  /**
   * El backend actual no expone este endpoint.
   * Retorna disponible por defecto para no bloquear el formulario de registro.
   */
  checkEmailAvailability(_email: string): Observable<CheckEmailResponse> {
    return of({ available: true });
  }

  /**
   * Actualiza la información personal del usuario autenticado.
   * PUT /admin/usuarios/perfil
   */
  updatePerfil(data: UpdatePerfilRequest): Observable<User> {
    return this.http
      .put<ProfileResponse>(`${this.API}/usuarios/perfil`, data)
      .pipe(
        map((res) => res.data!),
        tap((user) => {
          this.currentUser.set({ ...this.currentUser()!, ...user });
          this.persistUserMeta({ ...this.currentUser()!, ...user });
        }),
      );
  }

  /**
   * Cambia la contraseña del usuario autenticado.
   * POST /admin/auth/change-password
   */
  changePassword(data: ChangePasswordRequest): Observable<ApiOkResponse> {
    return this.http.post<ApiOkResponse>(`${this.API}/auth/change-password`, data);
  }

  /**
   * Cambio obligatorio de la contraseña temporal. El backend devuelve un token nuevo (sin la marca
   * de «debe cambiar»): se guarda, se apaga la marca del usuario y se sigue al panel.
   * POST /admin/auth/change-password
   */
  cambiarPasswordTemporal(data: ChangePasswordRequest): Observable<ApiOkResponse & { data?: { token?: string } }> {
    return this.http
      .post<ApiOkResponse & { data?: { token?: string } }>(`${this.API}/auth/change-password`, data)
      .pipe(
        tap((res) => {
          const token = res.data?.token;
          if (token) {
            this._accessToken.set(token);
            if (isPlatformBrowser(this.platformId)) localStorage.setItem('app_token', token);
          }
          const user = this.currentUser();
          if (user) {
            const actualizado = { ...user, debe_cambiar_password: false };
            this.currentUser.set(actualizado);
            this.persistUserMeta(actualizado);
          }
          this.router.navigate([this.destinoTrasEntrar()]);
        }),
      );
  }

  /**
   * El paso que va antes de cualquier pantalla, o `null` si no hay ninguno: primero cambiar la
   * contraseña temporal (el backend no deja hacer otra cosa) y después aceptar los Términos
   * vigentes (salvo entrando como otro usuario: un super admin no acepta por nadie).
   *
   * Los guards preguntan SOLO esto. Está separado de `inicioDelPanel` a propósito: si un guard
   * comparara con el inicio, a quien arranca en `/admin/contador` lo devolvería a su portada
   * desde cualquier pantalla, y desde la portada misma, en bucle.
   */
  pasoObligatorio(): string | null {
    const user = this.currentUser();
    if (user?.debe_cambiar_password) return '/auth/cambiar-password';
    if (user?.aceptacion_legal_pendiente && !this.isImpersonating()) return '/auth/aceptar-terminos';
    return null;
  }

  /**
   * La portada del panel según quién es: quien solo es contador arranca en «Mis empresas»
   * (`/admin/contador`); los demás, en el Inicio de siempre.
   */
  inicioDelPanel(): string {
    return esSoloContador(this.currentUser()) ? '/admin/contador' : '/admin/dashboard';
  }

  /**
   * Adónde va quien acaba de entrar (login, cambio de contraseña, Términos aceptados): el paso
   * obligatorio si queda alguno; si no, la pantalla que pidió un enlace `/cuenta/...` antes del
   * login; si no, su portada. El salto a la app de cada negocio lo hace el Inicio
   * (`saltarASuAppSiToca`), con la marca `SALTO_TRAS_LOGIN`.
   */
  destinoTrasEntrar(): string {
    const paso = this.pasoObligatorio();
    if (paso) return paso;
    const pedido = this.tomarDestinoPendiente();
    if (pedido) return pedido;
    const user = this.currentUser();
    // ADR-037 §3: el dueño (ni super admin ni solo contador) pasa por `/entrar`: un solo módulo →
    // salta a esa app (y ella lo deja en SU panel); módulos distintos → «¿A qué negocio entras?».
    if (!esSuperAdmin(user) && !esSoloContador(user) && (user?.negocios ?? []).length > 0) {
      return RUTA_SELECTOR;
    }
    // Quien es SOLO contador y acaba de iniciar sesión pasa por el Inicio, que lo manda al Portal
    // contable de su restaurante (o, sin restaurante, a «Mis empresas»). Sin la marca, no rebota.
    if (esSoloContador(this.currentUser()) && (this.currentUser()?.negocios ?? []).length > 0) {
      try {
        if (sessionStorage.getItem(SALTO_TRAS_LOGIN) === '1') return '/admin/dashboard';
      } catch {
        /* sin almacenamiento: «Mis empresas» */
      }
    }
    return this.inicioDelPanel();
  }

  /**
   * Un enlace `/cuenta/...` abierto sin sesión guarda aquí su destino; el login lo cumple después.
   * Vive en `sessionStorage`: se olvida al cerrar la pestaña y no viaja a otra.
   */
  guardarDestinoPendiente(ruta: string): void {
    if (isPlatformBrowser(this.platformId) && esRutaInterna(ruta)) {
      sessionStorage.setItem(CLAVE_DESTINO_PENDIENTE, ruta);
    }
  }

  /** Lee y borra el destino pendiente (se usa una sola vez). */
  private tomarDestinoPendiente(): string | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    const ruta = sessionStorage.getItem(CLAVE_DESTINO_PENDIENTE);
    sessionStorage.removeItem(CLAVE_DESTINO_PENDIENTE);
    return esRutaInterna(ruta) ? ruta : null;
  }

  /**
   * Acepta la versión vigente de los Términos y la Política; el backend guarda la constancia.
   * POST /admin/auth/aceptar-legales
   */
  aceptarLegales(): Observable<ApiOkResponse> {
    return this.http.post<ApiOkResponse>(`${this.API}/auth/aceptar-legales`, {}).pipe(
      tap(() => {
        const user = this.currentUser();
        if (user) {
          const actualizado = { ...user, aceptacion_legal_pendiente: false };
          this.currentUser.set(actualizado);
          this.persistUserMeta(actualizado);
        }
        this.router.navigate([this.destinoTrasEntrar()]);
      }),
    );
  }

  /**
   * Los oficios que se pueden contratar hoy, con el motor que los atiende.
   * GET /admin/rubros — pública, la landing la llama sin sesión.
   *
   * Es la fuente de la que salen los chips del selector. La landing lleva además una copia de
   * respaldo para el prerender; si esta llamada falla, se queda con ella.
   */
  getRubrosPublicos(): Observable<RubroPublico[]> {
    return this.http
      .get<ApiResponse<RubroPublico[]>>(`${this.API}/rubros`)
      .pipe(map((res) => res.data ?? []));
  }

  /**
   * Envía el código OTP de verificación para el registro trial.
   * POST /admin/auth/registro/enviar-codigo
   */
  enviarCodigoTrial(request: TrialEnviarCodigoRequest): Observable<TrialEnviarCodigoResponse> {
    return this.http.post<TrialEnviarCodigoResponse>(
      `${this.API}/auth/registro/enviar-codigo`,
      request,
    );
  }

  /**
   * Verifica el OTP y crea la cuenta trial automáticamente.
   * POST /admin/auth/registro/prueba/verificar
   */
  verificarYCrearTrial(request: TrialVerificarRequest): Observable<TrialVerificarResponse> {
    return this.http.post<TrialVerificarResponse>(
      `${this.API}/auth/registro/prueba/verificar`,
      request,
    );
  }

  /**
   * Retorna negocios del usuario con información de plan.
   * GET /admin/usuarios/mis-negocios-planes
   */
  getMisNegociosPlanInfo(): Observable<NegocioPlanInfo[]> {
    return this.http
      .get<ApiOkResponse & { data: NegocioPlanInfo[] }>(`${this.API}/usuarios/mis-negocios-planes`)
      .pipe(map((res) => res.data ?? []));
  }

  // ===================== Helpers privados =====================

  /**
   * Persiste metadatos NO sensibles del usuario en localStorage
   * para rehidratación de la UI al recargar (no tokens).
   */
  private persistUserMeta(user: User): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(
        'app_user_meta',
        JSON.stringify({
          id_usuario:      user.id_usuario,
          primer_nombre:   user.primer_nombre,
          segundo_nombre:  user.segundo_nombre,
          primer_apellido: user.primer_apellido,
          segundo_apellido: user.segundo_apellido,
          email:           user.email,
          num_identificacion: user.num_identificacion,
          // Para que una recarga no saque de la pantalla de cambio a quien aún tiene la temporal.
          debe_cambiar_password: user.debe_cambiar_password,
          aceptacion_legal_pendiente: user.aceptacion_legal_pendiente,
          negocios:        user.negocios,
          roles_globales:  user.roles_globales,
        }),
      );
    }
  }

}
