from datetime import datetime

from pydantic import BaseModel, Field

from neo_stock_team.schemas.base import TimezoneResponseModel


class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=6, max_length=128)
    email: str | None = None


class UserLogin(BaseModel):
    username: str
    password: str


class UserResponse(TimezoneResponseModel):
    id: str
    username: str
    email: str | None = None
    role: str
    is_active: bool
    created_at: datetime
    updated_at: datetime

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
