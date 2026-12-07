import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { LogoNegocioComponent, urlLogoNegocio } from './logo-negocio.component';

function montar(logo: string | null, nombre = 'Casa Alfa') {
  const f = TestBed.createComponent(LogoNegocioComponent);
  f.componentRef.setInput('logoUrl', logo);
  f.componentRef.setInput('nombre', nombre);
  f.detectChanges();
  return f;
}

describe('LogoNegocioComponent', () => {
  it('con logo pinta la imagen', () => {
    const f = montar('/uploads/x/logo.png?v=1');
    const img = (f.nativeElement as HTMLElement).querySelector('img');
    expect(img?.getAttribute('src')).toContain('/uploads/x/logo.png?v=1');
    expect(f.nativeElement.querySelector('.es-negocio__logo--img')).toBeTruthy();
  });

  it('sin logo cae a las iniciales', () => {
    const f = montar(null);
    expect((f.nativeElement as HTMLElement).querySelector('img')).toBeNull();
    expect(f.nativeElement.querySelector('.es-negocio__logo')?.textContent?.trim()).toBe('CA');
  });

  it('si la imagen falla, vuelve a las iniciales', () => {
    const f = montar('/uploads/x/roto.png');
    (f.nativeElement as HTMLElement).querySelector('img')!.dispatchEvent(new Event('error'));
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('img')).toBeNull();
    expect(f.nativeElement.querySelector('.es-negocio__logo')?.textContent?.trim()).toBe('CA');
  });

  it('una URL completa se deja tal cual', () => {
    expect(urlLogoNegocio('https://cdn.x/l.png')).toBe('https://cdn.x/l.png');
    expect(urlLogoNegocio(null)).toBeNull();
  });
});
