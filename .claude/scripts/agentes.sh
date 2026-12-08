#!/usr/bin/env bash
# Worktrees aislados para los agentes del orquestador (ver .claude/ORQUESTACION.md).
#
#   bash .claude/scripts/agentes.sh crear <nombre> [--sin-front] [--sin-back] [--desde <rama o commit>]
#   bash .claude/scripts/agentes.sh tests [argumentos de php artisan test]   (con candado por base: una sola corrida a la vez)
#   bash .claude/scripts/agentes.sh listar
#   bash .claude/scripts/agentes.sh borrar <nombre>
#
# Cada agente trabaja en <ARRANQUES_WT>/<nombre> (por defecto C:\dev\arranques-wt, fuera de OneDrive),
# en la rama agente/<nombre> creada desde el HEAD de la carpeta principal (o desde --desde, p. ej. la rama
# de otro agente para encadenar fases sin tocar la rama de trabajo), con su propia base MySQL
# inventario_test_<nombre>. Así dos agentes pueden correr Pest a la vez sin pisarse.
# Variables opcionales: ARRANQUES_WT (carpeta de los worktrees), MYSQL_BIN (carpeta bin de MySQL 8).
set -euo pipefail

RAIZ_WT="${ARRANQUES_WT:-/c/dev/arranques-wt}"
MYSQL_ARGS=(--host=127.0.0.1 --port=3307 --user=root)

fallar() { echo "agentes.sh: $*" >&2; exit 1; }

principal() {
    local comun
    comun="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || fallar "no estoy dentro del repositorio."
    dirname "$comun"
}

mysql_cli() {
    if [ -n "${MYSQL_BIN:-}" ]; then echo "$MYSQL_BIN/mysql"; return; fi
    local d
    for d in /c/mysql8/bin /d/mysql8/bin; do
        [ -x "$d/mysql.exe" ] && { echo "$d/mysql.exe"; return; }
    done
    command -v mysql || fallar "no encuentro el cliente mysql; defina MYSQL_BIN."
}

sql() { "$(mysql_cli)" "${MYSQL_ARGS[@]}" -N -e "$1"; }

exigir_mysql() {
    sql "SELECT 1" >/dev/null 2>&1 || fallar "MySQL no responde en 127.0.0.1:3307. Arránquelo con <carpeta-mysql>\\iniciar-mysql.cmd."
}

validar_nombre() {
    [[ "$1" =~ ^[a-z0-9][a-z0-9-]{0,30}$ ]] || fallar "nombre inválido '$1': minúsculas, números y guion (máx. 31)."
}

base_de() { echo "inventario_test_${1//-/_}"; }

crear() {
    local nombre="${1:-}"; shift || true
    validar_nombre "$nombre"
    local con_front=1 con_back=1 desde=HEAD
    while [ $# -gt 0 ]; do
        case "$1" in
            --sin-front) con_front=0 ;;
            --sin-back) con_back=0 ;;
            --desde) desde="${2:-}"; [ -n "$desde" ] || fallar "--desde necesita una rama o un commit."; shift ;;
            *) fallar "opción desconocida: $1" ;;
        esac
        shift
    done

    local raiz dir rama base
    raiz="$(principal)"; dir="$RAIZ_WT/$nombre"; rama="agente/$nombre"; base="$(base_de "$nombre")"
    [ -e "$dir" ] && fallar "ya existe $dir."
    git -C "$raiz" show-ref --verify --quiet "refs/heads/$rama" && fallar "ya existe la rama $rama."
    git -C "$raiz" rev-parse --verify --quiet "$desde^{commit}" >/dev/null || fallar "no existe '$desde'."
    exigir_mysql

    mkdir -p "$RAIZ_WT"
    git -C "$raiz" worktree add -q -b "$rama" "$dir" "$desde"

    # .env propio: cualquier artisan dentro del worktree usa solo la base del agente.
    sed -E "s/^DB_DATABASE=.*/DB_DATABASE=$base/" "$raiz/backend/.env" > "$dir/backend/.env"
    [ -f "$raiz/frontend/.env" ] && cp "$raiz/frontend/.env" "$dir/frontend/.env"
    sql "CREATE DATABASE IF NOT EXISTS \`$base\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

    if [ "$con_back" = 1 ]; then
        (cd "$dir/backend" && composer install --no-interaction --no-progress -q)
    fi
    if [ "$con_front" = 1 ]; then
        (cd "$dir/frontend" && npm ci --no-audit --no-fund --loglevel=error >/dev/null)
    fi

    echo "Worktree:  $dir"
    echo "Rama:      $rama (desde $(git -C "$dir" rev-parse --short HEAD); origen: $([ "$desde" = HEAD ] && git -C "$raiz" branch --show-current || echo "$desde"))"
    echo "Base:      $base"
    echo "Tests:     cd \"$dir\" && bash .claude/scripts/agentes.sh tests [--filter=...]"
}

# Candado por base de datos de pruebas: dos corridas de Pest sobre la misma base se pisan (migrate:fresh y
# truncados simultáneos dan fallos falsos 1146/1054/1412). El candado es un directorio (mkdir es atómico)
# con el PID de la corrida; si ese proceso ya no vive, el candado se rompe solo. Se libera al terminar,
# con Ctrl+C o al matar el script (trap).
CANDADOS="${ARRANQUES_CANDADOS:-${TMPDIR:-/tmp}/arranques-candados}"
CANDADO=""

liberar_candado() {
    if [ -n "$CANDADO" ] && [ "$(cat "$CANDADO/pid" 2>/dev/null)" = "$$" ]; then
        rm -rf "$CANDADO"
    fi
    CANDADO=""
}

# Vivo = el PID existe; sin archivo de PID (la corrida acaba de crear el candado) cuenta como vivo hasta 1 minuto.
candado_vigente() {
    local dir="$1" pid
    pid="$(cat "$dir/pid" 2>/dev/null || true)"
    if [ -z "$pid" ]; then
        [ -z "$(find "$dir" -maxdepth 0 -mmin +1 2>/dev/null)" ]
        return
    fi
    kill -0 "$pid" 2>/dev/null
}

tomar_candado() {
    local base="$1" dir="$CANDADOS/$1" intento
    mkdir -p "$CANDADOS"
    for intento in 1 2; do
        if mkdir "$dir" 2>/dev/null; then
            echo "$$" > "$dir/pid"
            echo "$(date '+%H:%M:%S') $(git rev-parse --show-toplevel)" > "$dir/info"
            CANDADO="$dir"
            trap liberar_candado EXIT
            trap 'liberar_candado; exit 130' INT
            trap 'liberar_candado; exit 143' TERM
            return 0
        fi
        if candado_vigente "$dir"; then
            fallar "otra corrida de Pest ya usa la base $base (PID $(cat "$dir/pid" 2>/dev/null || echo '?'), desde $(cat "$dir/info" 2>/dev/null || echo 'hace un momento')). Dos corridas sobre la misma base se pisan; espere a que termine."
        fi
        # Candado huérfano: se aparta con un mv (atómico: solo una corrida lo logra) y se vuelve a intentar.
        local pid_viejo apartado="$dir.huerfano.$$"
        pid_viejo="$(cat "$dir/pid" 2>/dev/null || true)"
        if mv "$dir" "$apartado" 2>/dev/null; then
            if [ "$(cat "$apartado/pid" 2>/dev/null || true)" != "$pid_viejo" ]; then
                # Se apartó un candado que otra corrida acababa de tomar: se devuelve y se aborta.
                mv "$apartado" "$dir" 2>/dev/null || true
                fallar "otra corrida de Pest acaba de tomar la base $base; espere a que termine."
            fi
            rm -rf "$apartado"
            echo "agentes.sh: se rompió el candado huérfano de la base $base (PID ${pid_viejo:-?} ya no vive)." >&2
        fi
    done
    fallar "no pude tomar el candado de la base $base; reintente."
}

tests() {
    local raiz actual base
    raiz="$(principal)"
    actual="$(git rev-parse --show-toplevel)"
    if [ "$actual" -ef "$raiz" ]; then
        base="inventario_test"      # carpeta principal: la base de siempre (phpunit.xml)
    else
        base="$(base_de "$(basename "$actual")")"
    fi
    [[ "$base" == inventario_test* ]] || fallar "base inesperada '$base'."
    exigir_mysql
    tomar_candado "$base"
    sql "CREATE DATABASE IF NOT EXISTS \`$base\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
    echo "Pest contra $base"
    # Sin exec ni "&&" final: el trap EXIT debe correr al terminar para liberar el candado.
    local codigo=0
    (cd "$actual/backend" && DB_DATABASE="$base" php artisan test "$@") || codigo=$?
    liberar_candado
    return "$codigo"
}

listar() {
    git -C "$(principal)" worktree list
    echo "--- bases de los agentes"
    sql "SHOW DATABASES LIKE 'inventario\\_test\\_%';" 2>/dev/null || echo "(MySQL apagado)"
}

borrar() {
    local nombre="${1:-}"
    validar_nombre "$nombre"
    local raiz dir rama base
    raiz="$(principal)"; dir="$RAIZ_WT/$nombre"; rama="agente/$nombre"; base="$(base_de "$nombre")"

    if [ -d "$dir" ]; then
        git -C "$raiz" worktree remove "$dir" \
            || fallar "el worktree tiene cambios sin commitear; revíselos o descártelos antes de borrarlo."
    fi
    git -C "$raiz" worktree prune
    sql "DROP DATABASE IF EXISTS \`$base\`;" 2>/dev/null || echo "Aviso: no pude borrar $base (¿MySQL apagado?)."
    # Pest --parallel crea <base>_test_1..N: también se borran (si no, quedan huérfanas).
    local paralela
    for paralela in $(sql "SHOW DATABASES LIKE '${base}\_test\_%';" 2>/dev/null | tr -d '\r'); do
        sql "DROP DATABASE IF EXISTS \`$paralela\`;" 2>/dev/null || true
    done

    if git -C "$raiz" show-ref --verify --quiet "refs/heads/$rama"; then
        if git -C "$raiz" branch -d "$rama" >/dev/null 2>&1; then
            echo "Rama $rama borrada (ya estaba integrada)."
        else
            echo "La rama $rama tiene commits sin integrar: se conserva."
        fi
    fi
    echo "Listo: $nombre."
}

case "${1:-}" in
    crear) shift; crear "$@" ;;
    tests) shift; tests "$@" ;;
    listar) listar ;;
    borrar) shift; borrar "$@" ;;
    *) sed -n '2,8p' "$0"; exit 1 ;;
esac
