from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect, status

from app.core.security import resolve_user_from_token
from app.core.ws_manager import ws_manager
from app.db.session import SessionLocal

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/alerts")
async def alerts_websocket(
    websocket: WebSocket,
    token: str | None = Query(default=None),
) -> None:
    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Missing token")
        return

    with SessionLocal() as db:
        try:
            user = resolve_user_from_token(token, db)
            user_id = user.user_id
            role = user.role.value
        except HTTPException:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Unauthorized")
            return

    client = await ws_manager.connect(websocket, user_id=user_id, role=role)
    try:
        await websocket.send_json(
            ws_manager.build_envelope(
                "ws.connected",
                {"user_id": user_id, "role": role},
            )
        )
        while True:
            # Keep connection alive; ignore unexpected client payloads
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(client)
    except Exception:
        ws_manager.disconnect(client)
