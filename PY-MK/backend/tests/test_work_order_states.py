import pytest

from app.modules.work_orders.services.states import can_transition, requires_note


@pytest.mark.parametrize("actor,expected", [("assignee", True), ("admin", False), ("client", False)])
def test_solo_el_tecnico_asignado_inicia(actor, expected):
    """Solo el técnico asignado puede iniciar la orden."""
    assert can_transition("work_order", "assigned", "in_progress", actor) is expected


@pytest.mark.parametrize(
    "to_status,actor,expected",
    [
        ("on_hold", "assignee", True),
        ("on_hold", "admin", False),
        ("on_hold", "client", False),
        ("on_hold", "system", False),
        ("completed", "assignee", True),
        ("completed", "admin", False),
        ("completed", "client", False),
        ("completed", "system", False),
    ],
)
def test_solo_el_tecnico_asignado_pausa_y_termina(to_status, actor, expected):
    """Solo el técnico asignado puede pausar o terminar la orden en progreso."""
    assert can_transition("work_order", "in_progress", to_status, actor) is expected


def test_cliente_da_conformidad_u_observa():
    """El cliente puede aceptar o devolver la orden completada; el técnico no puede devolverla."""
    assert can_transition("work_order", "completed", "accepted", "client") is True
    assert can_transition("work_order", "completed", "in_progress", "client") is True
    assert can_transition("work_order", "completed", "in_progress", "assignee") is False


def test_solo_admin_asigna_y_cierra():
    """Solo admin asigna y cierra; assignee y client no pueden."""
    assert can_transition("work_order", "pending_assignment", "assigned", "admin") is True
    assert can_transition("work_order", "accepted", "closed", "admin") is True
    assert can_transition("work_order", "pending_assignment", "assigned", "assignee") is False
    assert can_transition("work_order", "pending_assignment", "assigned", "client") is False
    assert can_transition("work_order", "accepted", "closed", "assignee") is False
    assert can_transition("work_order", "accepted", "closed", "client") is False


def test_cancelar_solo_antes_de_empezar():
    """Solo admin cancela antes de empezar; en progreso nadie cancela."""
    assert can_transition("work_order", "pending_assignment", "cancelled", "admin") is True
    assert can_transition("work_order", "assigned", "cancelled", "admin") is True
    for actor in ("admin", "client", "assignee", "system"):
        assert can_transition("work_order", "in_progress", "cancelled", actor) is False


def test_la_orden_nace_de_la_cotizacion():
    """La orden nace de la cotización solo por el sistema."""
    for actor, expected in (("system", True), ("admin", False), ("client", False), ("assignee", False)):
        assert can_transition("work_order", None, "pending_assignment", actor) is expected


def test_cotizacion_aprobada_es_final():
    """Desde quote approved no se puede volver a draft, sent ni rejected."""
    for to_status in ("draft", "sent", "rejected"):
        for actor in ("admin", "client", "assignee", "system"):
            assert can_transition("quote", "approved", to_status, actor) is False


def test_cliente_aprueba_o_rechaza_la_enviada():
    """Cliente y admin aprueban o rechazan cotización enviada; draft no se aprueba."""
    assert can_transition("quote", "sent", "approved", "client") is True
    assert can_transition("quote", "sent", "rejected", "client") is True
    assert can_transition("quote", "sent", "approved", "admin") is True
    assert can_transition("quote", "sent", "rejected", "admin") is True
    for actor in ("admin", "client", "assignee", "system"):
        assert can_transition("quote", "draft", "approved", actor) is False


def test_notas_obligatorias():
    """Las transiciones sensibles exigen nota según actor."""
    assert requires_note("work_order", "in_progress", "on_hold", "assignee") is True
    assert requires_note("work_order", "assigned", "cancelled", "admin") is True
    assert requires_note("quote", "sent", "approved", "admin") is True
    assert requires_note("quote", "sent", "approved", "client") is False


def test_transicion_desconocida_es_false():
    """Una transición desconocida devuelve False y no lanza excepción."""
    assert can_transition("work_order", "closed", "in_progress", "admin") is False
