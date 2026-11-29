package api

import (
	"strings"
	"testing"
)

/* ---------- armaCanchasQuery: filtro por texto de GET /api/canchas ---------- */

func TestArmaCanchasQuerySinTexto(t *testing.T) {
	for _, caso := range []string{"", "   "} {
		consulta, args := armaCanchasQuery(caso)
		if consulta != sqlCanchasMapa {
			t.Errorf("texto %q: la consulta cambió, debía quedar igual", caso)
		}
		if args != nil {
			t.Errorf("texto %q: args = %v, esperaba nil", caso, args)
		}
	}
}

func TestArmaCanchasQueryConTexto(t *testing.T) {
	consulta, args := armaCanchasQuery(" picadito ")

	if !strings.HasPrefix(consulta, sqlCanchasMapa) {
		t.Error("la consulta base se tocó")
	}
	if !strings.Contains(consulta, "AND (LOWER(COALESCE(ca.nombre, '')) LIKE ?") {
		t.Error("falta el filtro sobre la cancha")
	}
	// Se busca también en el complejo: es lo que permite mostrar una
	// cancha que todavía no tiene ningún partido.
	// 5 columnas (cancha, nombre, dirección, barrio, ciudad) -> 5 placeholders.
	if n := strings.Count(consulta, "LIKE ?"); n != 5 {
		t.Errorf("placeholders LIKE = %d, esperaba 5", n)
	}
	for _, campo := range []string{"ca.nombre", "c.nombre", "c.direccion", "c.barrio", "c.ciudad"} {
		if !strings.Contains(consulta, campo) {
			t.Errorf("falta el filtro sobre %s", campo)
		}
	}

	// 5 columnas -> 5 argumentos, y el texto va recortado y con comodines.
	if len(args) != 5 {
		t.Fatalf("args = %d, esperaba 5", len(args))
	}
	for _, a := range args {
		if a != "%picadito%" {
			t.Errorf("arg = %v, esperaba %%picadito%%", a)
		}
	}
}

// La consulta usa placeholders (?), nunca texto interpolado: el usuario
// no puede meter SQL por el parámetro q.
func TestArmaCanchasQueryNoInterpola(t *testing.T) {
	consulta, args := armaCanchasQuery("'; DROP TABLE COMPLEJO; --")
	if strings.Contains(consulta, "DROP TABLE") {
		t.Error("el texto del usuario quedó dentro de la consulta")
	}
	if len(args) != 5 {
		t.Fatalf("args = %d, esperaba 5", len(args))
	}
	for _, a := range args {
		if !strings.Contains(a.(string), "DROP TABLE") {
			t.Error("el patrón debía llevar el texto literal (como parámetro)")
		}
	}
}
