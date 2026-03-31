from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.models.user import User
from neo_stock_team.repositories import department as dept_repo
from neo_stock_team.schemas.department import DepartmentCreate, DepartmentResponse, DepartmentUpdate

router = APIRouter(prefix="/api/departments", tags=["departments"])


@router.post("", response_model=DepartmentResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: DepartmentCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    return await dept_repo.create_department(session, owner_id=current_user.id, **body.model_dump())


@router.get("", response_model=list[DepartmentResponse])
async def list_all(
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    return await dept_repo.list_departments(session, owner_id=owner_id)


@router.get("/{dept_id}", response_model=DepartmentResponse)
async def get_one(
    dept_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    dept = await dept_repo.get_department(session, dept_id, owner_id=owner_id)
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department 不存在")
    return dept


@router.put("/{dept_id}", response_model=DepartmentResponse)
async def update(
    dept_id: str,
    body: DepartmentUpdate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    dept = await dept_repo.get_department(session, dept_id, owner_id=owner_id)
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department 不存在")
    return await dept_repo.update_department(session, dept, **body.model_dump(exclude_unset=True))


@router.delete("/{dept_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    dept_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    dept = await dept_repo.get_department(session, dept_id, owner_id=owner_id)
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department 不存在")
    await dept_repo.delete_department(session, dept)
