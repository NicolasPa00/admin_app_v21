// Los íconos de la Bandeja y su proveedor viven en su propio archivo (rediseño 2026-12). Con
// `new LucideIconProvider(ICONOS_BANDEJA)` escrito dentro del decorador, el recambio en caliente
// de `ng serve` regeneraba los metadatos del componente sin pasarle `ICONOS_BANDEJA` y la consola
// daba «ICONOS_BANDEJA is not defined». Con el proveedor ya armado aquí, el decorador solo nombra
// un identificador importado, como hace con `imports`. El build de producción nunca falló.
import { Provider } from '@angular/core';
import { LUCIDE_ICONS, LucideIconProvider } from 'lucide-angular';
import {
  MessageSquare,
  Send,
  Loader2,
  AlertCircle,
  Bot,
  Clock,
  TriangleAlert,
  RefreshCw,
  Inbox,
  Search,
  X,
  Check,
  Building2,
  CheckCheck,
  BotMessageSquare,
  Ban,
  BellOff,
  Flag,
  ShieldAlert,
  MessageCircle,
  User,
  FileText,
  Settings,
  Smartphone,
  Pause,
  Play,
  ChartColumn,
  ClipboardList,
  MousePointerClick,
  Reply,
  Sparkles,
  Download,
  Lock,
  // Los de Ajustes, el historial de análisis y la vista previa del saludo (2026-11-03).
  Bike,
  History,
  Info,
  Package,
  RotateCcw,
  ShoppingBag,
  Wallet,
  ChevronDown,
  ListChecks,
  // Archivos, respuestas rápidas y barra de 24 h (2026-11-10).
  Paperclip,
  Timer,
  Plus,
  Pencil,
  Trash2,
  ImageIcon,
  ChevronUp,
  // La flecha de volver del chat a pantalla completa y el visor de fotos y videos (2026-11-11).
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  // Lo que llega sin texto: ubicación, contacto, reacción (2026-11-11).
  MapPin,
  Contact,
  ThumbsUp,
  // «Más acciones» de la barra (rediseño 2026-12).
  DotsThree,
} from '../../../core/icons/phosphor';

/**
 * Los íconos que pinta la Bandeja. Tiene su PROPIO proveedor y, como LUCIDE_ICONS es `multi`, el
 * más cercano tapa al de la app: un ícono que no esté aquí no sale aunque exista en
 * `core/icons/phosphor` (y Angular corta el render). Exportado para que
 * las pruebas lo comparen con la plantilla.
 */
export const ICONOS_BANDEJA = {
  MessageSquare,
  Send,
  Loader2,
  AlertCircle,
  Bot,
  Clock,
  TriangleAlert,
  RefreshCw,
  Inbox,
  Search,
  X,
  Check,
  Building2,
  CheckCheck,
  BotMessageSquare,
  Ban,
  BellOff,
  Flag,
  ShieldAlert,
  MessageCircle,
  User,
  FileText,
  Settings,
  Smartphone,
  Pause,
  Play,
  ChartColumn,
  ClipboardList,
  MousePointerClick,
  Reply,
  Sparkles,
  Download,
  Lock,
  Bike,
  History,
  Info,
  Package,
  RotateCcw,
  ShoppingBag,
  Wallet,
  ChevronDown,
  ListChecks,
  Paperclip,
  Timer,
  Plus,
  Pencil,
  Trash2,
  ImageIcon,
  ChevronUp,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Contact,
  ThumbsUp,
  DotsThree,
};

/**
 * `viewProviders` y no `providers` (ver el decorador de BandejaComponent): como LUCIDE_ICONS es
 * `multi`, el más cercano tapa al de la app.
 */
export const PROVEEDOR_ICONOS_BANDEJA: Provider = {
  provide: LUCIDE_ICONS,
  multi: true,
  useValue: new LucideIconProvider(ICONOS_BANDEJA),
};
