"""Jerarquia de subtareas al leer issues de GitHub.

Vive aparte de `test_sincronizar_github.py` porque no toca la base de datos:
`leer_issues` es una lectura pura contra la API, y probarla sin levantar la
aplicacion deja claro que no depende de ella.
"""

import base64
import json

import httpx

from app.modules.projects import github_sync


def _repo_con_subtareas(llamadas, *, falla_el_padre=False):
    """Un repositorio con un padre (#20) y dos hijos (#21 de otra persona, #22 mio)."""
    manifiesto = json.dumps({"version": 1, "template": "x", "omitted": [],
                             "tareas": {"habilitadas": True, "ramas": {}}}).encode()

    def responder(request):
        llamadas.append(request.url.path)
        # Con github_user, leer_issues comprueba antes que la persona sea
        # colaboradora y que el manifiesto habilite las tareas.
        if "/collaborators/" in request.url.path:
            return httpx.Response(204)
        if request.url.path.endswith("/contents/ninjatech.json"):
            return httpx.Response(200, json={
                "encoding": "base64", "size": len(manifiesto),
                "content": base64.b64encode(manifiesto).decode(),
            })
        if request.url.path.endswith("/sub_issues"):
            if falla_el_padre:
                return httpx.Response(500, json={})
            return httpx.Response(200, json=[{"id": 121, "number": 21}, {"id": 122, "number": 22}])
        return httpx.Response(200, json=[
            {"id": 120, "number": 20, "title": "API sobre el motor", "state": "open",
             "assignees": [{"login": "otra"}], "milestone": {"title": "Desarrollo"},
             "sub_issues_summary": {"completed": 1, "total": 2}},
            {"id": 121, "number": 21, "title": "API: pedidos", "state": "closed",
             "assignees": [{"login": "otra"}], "milestone": {"title": "Desarrollo"},
             "sub_issues_summary": {"completed": 0, "total": 0}},
            {"id": 122, "number": 22, "title": "API: programar", "state": "open",
             "assignees": [{"login": "yo"}], "milestone": {"title": "Desarrollo"},
             "sub_issues_summary": {"completed": 0, "total": 0}},
        ])
    return responder


def _preparar(monkeypatch, responder):
    cliente = httpx.Client(transport=httpx.MockTransport(responder))
    monkeypatch.setattr(github_sync.httpx, "Client", lambda **_: cliente)
    monkeypatch.setattr(github_sync, "_token", lambda *_: "prueba")


def test_las_subtareas_se_leen_del_resumen_que_ya_viene_en_el_listado(monkeypatch):
    llamadas = []
    _preparar(monkeypatch, _repo_con_subtareas(llamadas))
    issues = {i.numero: i for i in github_sync.leer_issues("acme", "app")}

    assert (issues[20].subtareas_hechas, issues[20].subtareas_total) == (1, 2)
    # Un issue sin subtareas es 0 de 0, no 0 de algo.
    assert (issues[21].subtareas_hechas, issues[21].subtareas_total) == (0, 0)
    # Solo se pregunta por el padre: los dos hijos no cuestan ninguna llamada.
    assert [x for x in llamadas if x.endswith("/sub_issues")] == ["/repos/acme/app/issues/20/sub_issues"]


def test_una_subtarea_conserva_su_padre_aunque_el_padre_sea_de_otra_persona(monkeypatch):
    llamadas = []
    _preparar(monkeypatch, _repo_con_subtareas(llamadas))
    mios = github_sync.leer_issues("acme", "app", github_user="yo")

    # Solo es mio el 22, pero sigue sabiendo de que cuelga: sin esto apareceria
    # una hoja suelta sin indicar de que arbol es.
    assert [i.numero for i in mios] == [22]
    assert (mios[0].padre_numero, mios[0].padre_titulo) == (20, "API sobre el motor")


def test_un_hijo_de_otro_repositorio_no_se_asocia_por_numero(monkeypatch):
    responder = _repo_con_subtareas([])

    def respuesta(request):
        if request.url.path.endswith("/sub_issues"):
            # El #22 de otro repo comparte número con el issue local, pero no su id.
            return httpx.Response(200, json=[{"id": 121, "number": 21}, {"id": 922, "number": 22}])
        return responder(request)

    _preparar(monkeypatch, respuesta)
    issues = {i.numero: i for i in github_sync.leer_issues("acme", "app")}
    assert issues[21].padre_numero == 20
    assert issues[22].padre_numero is None
    assert issues[22].padre_titulo is None
    assert issues[20].subtareas_total == 2


def test_un_padre_que_falla_no_tumba_la_lectura(monkeypatch):
    llamadas = []
    _preparar(monkeypatch, _repo_con_subtareas(llamadas, falla_el_padre=True))
    issues = {i.numero: i for i in github_sync.leer_issues("acme", "app")}

    # Se pierde la jerarquia, que es como estaba antes; no se pierde el issue.
    assert len(issues) == 3
    assert issues[22].padre_numero is None
    # El resumen del padre sigue estando: viene del listado, no de la llamada.
    assert issues[20].subtareas_total == 2


def test_no_se_consultan_mas_padres_que_el_tope(monkeypatch):
    consultados = []

    def responder(request):
        if request.url.path.endswith("/sub_issues"):
            consultados.append(request.url.path)
            return httpx.Response(200, json=[])
        return httpx.Response(200, json=[
            {"number": n, "title": f"Padre {n}", "state": "open", "assignees": [],
             "milestone": None, "sub_issues_summary": {"completed": 0, "total": 3}}
            for n in range(1, github_sync._MAX_PADRES + 11)
        ])

    _preparar(monkeypatch, responder)
    github_sync.leer_issues("acme", "app")
    # Sin tope, un repositorio con cientos de padres convertiria una lectura
    # en una tormenta de peticiones.
    assert len(consultados) == github_sync._MAX_PADRES


def test_invalid_optional_parent_data_keeps_tasks_and_ignores_foreign_links(monkeypatch):
    """Una respuesta parcial de la jerarquía no bloquea el listado de tareas."""
    responder = _repo_con_subtareas([])

    def respond(request):
        if request.url.path.endswith("/sub_issues"):
            return httpx.Response(200, json=[None, {"id": [121]}, {"id": 121.0}, {"id": 122}])
        return responder(request)

    _preparar(monkeypatch, respond)
    issues = {issue.numero: issue for issue in github_sync.leer_issues("marksato13", "leyenda-7")}
    assert set(issues) == {20, 21, 22}
    assert issues[21].padre_numero is None
    assert issues[22].padre_numero == 20
