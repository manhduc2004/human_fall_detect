from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket


@dataclass
class WSClient:
    websocket: WebSocket
    user_id: str
    role: str


class ConnectionManager:
    def __init__(self) -> None:
        self._clients: list[WSClient] = []
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(self, websocket: WebSocket, user_id: str, role: str) -> WSClient:
        await websocket.accept()
        client = WSClient(websocket=websocket, user_id=user_id, role=role)
        self._clients.append(client)
        return client

    def disconnect(self, client: WSClient) -> None:
        if client in self._clients:
            self._clients.remove(client)

    @staticmethod
    def build_envelope(event_type: str, data: dict[str, Any]) -> dict[str, Any]:
        return {
            "type": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": data,
        }

    async def broadcast(
        self,
        event_type: str,
        data: dict[str, Any],
        roles: set[str] | None = None,
        user_ids: set[str] | None = None,
    ) -> None:
        payload = self.build_envelope(event_type, data)
        dead: list[WSClient] = []
        for client in list(self._clients):
            if roles is not None and client.role not in roles:
                continue
            if user_ids is not None and client.user_id not in user_ids:
                continue
            try:
                await client.websocket.send_json(payload)
            except Exception:
                dead.append(client)
        for client in dead:
            self.disconnect(client)

    def broadcast_threadsafe(
        self,
        event_type: str,
        data: dict[str, Any],
        roles: set[str] | None = None,
        user_ids: set[str] | None = None,
    ) -> None:
        if self._loop is None or self._loop.is_closed() or not self._clients:
            return
        self._loop.call_soon_threadsafe(
            lambda: asyncio.create_task(self.broadcast(event_type, data, roles=roles, user_ids=user_ids))
        )


ws_manager = ConnectionManager()
