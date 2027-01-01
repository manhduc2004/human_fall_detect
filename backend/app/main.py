from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.ws_manager import ws_manager
from app.routers import auth, doctor, media, nurse, ws
from app.workers.runtime import camera_worker, stage2_worker

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ws_manager.bind_loop(asyncio.get_running_loop())
    stage2_worker.start()
    camera_worker.start()
    try:
        yield
    finally:
        camera_worker.stop()
        stage2_worker.stop()


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(nurse.router)
app.include_router(doctor.router)
app.include_router(media.router)
app.include_router(ws.router)
