from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.security import slugify
from app.db.session import get_db
from app.models.entities import (
    Business,
    BusinessHour,
    BusinessImage,
    PaymentReceipt,
    PromoCode,
    PromoCodeRedemption,
    Promotion,
    Subscription,
    SubscriptionPlan,
    User,
)
from app.models.enums import PromotionStatusEnum, ReceiptStatusEnum, SubscriptionStatusEnum
from app.schemas.api import (
    ActivateCodeIn,
    BusinessHourOut,
    BusinessIn,
    BusinessImageOut,
    BusinessOut,
    FilePathOut,
    MessageResponse,
    PaymentReceiptCreateIn,
    PlanOut,
    PromotionCreateIn,
    PromotionOut,
    ReceiptOut,
    SubscriptionUpgradeIn,
)
from app.services.audit import log_action
from app.services.notifications import queue_notification

router = APIRouter()


def _ensure_business(db: Session, user: User) -> Business:
    business = db.scalar(select(Business).where(Business.owner_user_id == user.id))
    if business:
        return business

    business = Business(
        owner_user_id=user.id,
        slug=f'pendiente-{str(user.id)[:8]}',
        name=f'Negocio de {user.full_name}',
        published=False,
    )
    db.add(business)
    db.flush()
    return business


def _normalize_promo_code(raw: str) -> str:
    return ''.join(ch for ch in str(raw or '').upper() if ch.isalnum())


def _serialize_business(db: Session, business: Business) -> BusinessOut:
    hours = db.scalars(select(BusinessHour).where(BusinessHour.business_id == business.id)).all()
    images = db.scalars(select(BusinessImage).where(BusinessImage.business_id == business.id).order_by(BusinessImage.position)).all()

    return BusinessOut(
        id=business.id,
        owner_user_id=business.owner_user_id,
        slug=business.slug,
        name=business.name,
        address=business.address,
        locality=business.locality,
        category=business.category,
        description=business.description,
        whatsapp=business.whatsapp,
        instagram=business.instagram,
        facebook=business.facebook,
        youtube=business.youtube,
        has_delivery=business.has_delivery,
        logo_path=business.logo_path,
        published=business.published,
        hours=[
            BusinessHourOut(
                id=h.id,
                day_of_week=h.day_of_week,
                is_open=h.is_open,
                open_time=h.open_time,
                close_time=h.close_time,
            )
            for h in hours
        ],
        images=[BusinessImageOut(id=i.id, file_path=i.file_path, position=i.position) for i in images],
    )


@router.get('/business', response_model=BusinessOut)
def get_business(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> BusinessOut:
    business = _ensure_business(db, user)
    db.commit()
    return _serialize_business(db, business)


@router.put('/business', response_model=BusinessOut)
def upsert_business(payload: BusinessIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> BusinessOut:
    business = _ensure_business(db, user)

    business.name = payload.name
    business.slug = slugify(payload.name) or business.slug
    business.address = payload.address
    business.locality = payload.locality
    business.category = payload.category
    business.description = payload.description
    business.whatsapp = payload.whatsapp
    business.instagram = payload.instagram
    business.facebook = payload.facebook
    business.youtube = payload.youtube
    business.has_delivery = payload.has_delivery
    business.logo_path = payload.logo_path
    business.published = payload.published

    db.query(BusinessHour).filter(BusinessHour.business_id == business.id).delete()
    for hour in payload.hours:
        db.add(
            BusinessHour(
                business_id=business.id,
                day_of_week=hour.day_of_week,
                is_open=hour.is_open,
                open_time=hour.open_time,
                close_time=hour.close_time,
            )
        )

    log_action(db, actor_user_id=user.id, action='business_upsert', entity_type='business', entity_id=str(business.id))
    db.commit()
    db.refresh(business)
    return _serialize_business(db, business)


@router.post('/business/images', response_model=BusinessImageOut)
async def upload_business_image(
    file: UploadFile = File(...),
    position: int = Form(0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> BusinessImageOut:
    business = _ensure_business(db, user)
    total = db.scalar(select(func.count(BusinessImage.id)).where(BusinessImage.business_id == business.id)) or 0
    if total >= 10:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Maximo 10 imagenes por negocio')

    ext = Path(file.filename or '').suffix.lower() or '.bin'
    settings = get_settings()
    folder = settings.upload_path / 'business-images' / str(business.id)
    folder.mkdir(parents=True, exist_ok=True)
    local_name = f'{uuid4().hex}{ext}'
    target = folder / local_name

    content = await file.read()
    target.write_bytes(content)

    rel_path = str(Path('uploads') / 'business-images' / str(business.id) / local_name).replace('\\', '/')
    image = BusinessImage(business_id=business.id, file_path=rel_path, position=position)
    db.add(image)
    log_action(db, actor_user_id=user.id, action='business_image_upload', entity_type='business', entity_id=str(business.id))
    db.commit()
    db.refresh(image)
    return BusinessImageOut(id=image.id, file_path=image.file_path, position=image.position)


@router.delete('/business/images', response_model=MessageResponse)
def delete_business_image(image_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> MessageResponse:
    business = _ensure_business(db, user)
    image = db.get(BusinessImage, image_id)
    if not image or image.business_id != business.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Imagen no encontrada')

    db.delete(image)
    log_action(db, actor_user_id=user.id, action='business_image_delete', entity_type='business_image', entity_id=str(image_id))
    db.commit()
    return MessageResponse(message='Imagen eliminada')


@router.post('/promotions/images', response_model=FilePathOut)
async def upload_promotion_image(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FilePathOut:
    business = _ensure_business(db, user)
    if file.content_type and not str(file.content_type).lower().startswith('image/'):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Solo se permiten imagenes')
    ext = Path(file.filename or '').suffix.lower() or '.bin'
    allowed_ext = {'.jpg', '.jpeg', '.png', '.webp', '.gif'}
    if ext not in allowed_ext:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Formato de imagen no permitido')

    content = await file.read()
    max_bytes = 5 * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='La imagen supera el limite de 5MB')

    settings = get_settings()
    folder = settings.upload_path / 'promotion-images' / str(business.id)
    folder.mkdir(parents=True, exist_ok=True)
    local_name = f'{uuid4().hex}{ext}'
    target = folder / local_name
    target.write_bytes(content)

    rel_path = str(Path('uploads') / 'promotion-images' / str(business.id) / local_name).replace('\\', '/')
    log_action(db, actor_user_id=user.id, action='promotion_image_upload', entity_type='business', entity_id=str(business.id))
    db.commit()
    return FilePathOut(file_path=rel_path)


@router.get('/promotions', response_model=list[PromotionOut])
def list_promotions(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[PromotionOut]:
    business = _ensure_business(db, user)
    rows = db.scalars(select(Promotion).where(Promotion.business_id == business.id).order_by(Promotion.created_at.desc())).all()
    return [
        PromotionOut(
            id=r.id,
            business_id=r.business_id,
            title=r.title,
            content_html=r.content_html,
            image_path=r.image_path,
            status=r.status.value,
            published_at=r.published_at,
            starts_at=r.starts_at,
            ends_at=r.ends_at,
            relaunch_count=r.relaunch_count,
        )
        for r in rows
    ]


@router.post('/promotions', response_model=PromotionOut)
def create_promotion(payload: PromotionCreateIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> PromotionOut:
    business = _ensure_business(db, user)
    promo = Promotion(
        business_id=business.id,
        title=payload.title,
        content_html=payload.content_html,
        image_path=payload.image_path,
        starts_at=payload.starts_at,
        ends_at=payload.ends_at,
        status=PromotionStatusEnum.draft,
    )
    db.add(promo)
    log_action(db, actor_user_id=user.id, action='promotion_create', entity_type='promotion', entity_id=str(promo.id))
    db.commit()
    db.refresh(promo)
    return PromotionOut(
        id=promo.id,
        business_id=promo.business_id,
        title=promo.title,
        content_html=promo.content_html,
        image_path=promo.image_path,
        status=promo.status.value,
        published_at=promo.published_at,
        starts_at=promo.starts_at,
        ends_at=promo.ends_at,
        relaunch_count=promo.relaunch_count,
    )


def _validate_publish_limits(db: Session, business_id: UUID, promotion_id: UUID | None = None) -> None:
    now = datetime.now(UTC)
    month_start = datetime(now.year, now.month, 1, tzinfo=UTC)
    month_end = datetime(now.year + (1 if now.month == 12 else 0), 1 if now.month == 12 else now.month + 1, 1, tzinfo=UTC)

    count_month = db.scalar(
        select(func.count(Promotion.id)).where(
            and_(
                Promotion.business_id == business_id,
                Promotion.status == PromotionStatusEnum.published,
                Promotion.published_at >= month_start,
                Promotion.published_at < month_end,
            )
        )
    ) or 0

    if count_month >= 4:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Limite de 4 promociones por mes alcanzado')

    one_week_ago = now - timedelta(days=7)
    recent = db.scalar(
        select(func.count(Promotion.id)).where(
            and_(
                Promotion.business_id == business_id,
                Promotion.status == PromotionStatusEnum.published,
                Promotion.published_at >= one_week_ago,
                Promotion.id != promotion_id if promotion_id else True,
            )
        )
    ) or 0

    if recent > 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Solo se permite una promocion publicada por semana')


@router.post('/promotions/{promotion_id}/publish', response_model=PromotionOut)
def publish_promotion(promotion_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> PromotionOut:
    business = _ensure_business(db, user)
    promo = db.get(Promotion, promotion_id)
    if not promo or promo.business_id != business.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Promocion no encontrada')

    _validate_publish_limits(db, business.id, promotion_id=promo.id)
    promo.status = PromotionStatusEnum.published
    promo.published_at = datetime.now(UTC)
    log_action(db, actor_user_id=user.id, action='promotion_publish', entity_type='promotion', entity_id=str(promo.id))
    db.commit()
    db.refresh(promo)
    return PromotionOut(
        id=promo.id,
        business_id=promo.business_id,
        title=promo.title,
        content_html=promo.content_html,
        image_path=promo.image_path,
        status=promo.status.value,
        published_at=promo.published_at,
        starts_at=promo.starts_at,
        ends_at=promo.ends_at,
        relaunch_count=promo.relaunch_count,
    )


@router.post('/promotions/{promotion_id}/relaunch', response_model=PromotionOut)
def relaunch_promotion(promotion_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> PromotionOut:
    business = _ensure_business(db, user)
    promo = db.get(Promotion, promotion_id)
    if not promo or promo.business_id != business.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Promocion no encontrada')

    _validate_publish_limits(db, business.id, promotion_id=promo.id)
    promo.status = PromotionStatusEnum.published
    promo.published_at = datetime.now(UTC)
    promo.relaunch_count += 1
    log_action(db, actor_user_id=user.id, action='promotion_relaunch', entity_type='promotion', entity_id=str(promo.id))
    db.commit()
    db.refresh(promo)
    return PromotionOut(
        id=promo.id,
        business_id=promo.business_id,
        title=promo.title,
        content_html=promo.content_html,
        image_path=promo.image_path,
        status=promo.status.value,
        published_at=promo.published_at,
        starts_at=promo.starts_at,
        ends_at=promo.ends_at,
        relaunch_count=promo.relaunch_count,
    )


@router.get('/plans', response_model=list[PlanOut])
def list_plans(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[PlanOut]:
    rows = db.scalars(select(SubscriptionPlan).where(SubscriptionPlan.is_active.is_(True)).order_by(SubscriptionPlan.months)).all()
    return [
        PlanOut(
            id=r.id,
            code=r.code,
            name=r.name,
            months=r.months,
            price_cop=r.price_cop,
            max_images=r.max_images,
            max_promotions_month=r.max_promotions_month,
        )
        for r in rows
    ]


@router.post('/subscriptions/activate-code', response_model=MessageResponse)
def activate_code(payload: ActivateCodeIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> MessageResponse:
    business = _ensure_business(db, user)
    normalized = _normalize_promo_code(payload.code)
    all_codes = db.scalars(select(PromoCode).where(PromoCode.is_active.is_(True))).all()
    code = next((row for row in all_codes if _normalize_promo_code(row.code) == normalized), None)
    if not code:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Codigo no valido')

    expires_at = code.expires_at
    if expires_at:
        now = datetime.now(UTC)
        if expires_at.tzinfo is None:
            now = now.replace(tzinfo=None)
        if expires_at < now:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Codigo expirado')

    already = db.scalar(
        select(func.count(PromoCodeRedemption.id)).where(
            PromoCodeRedemption.promo_code_id == code.id,
            PromoCodeRedemption.business_id == business.id,
        )
    ) or 0
    if already:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Codigo ya usado por este negocio')

    plan = db.scalar(select(SubscriptionPlan).where(SubscriptionPlan.code == 'TRIAL30'))
    if not plan:
        plan = SubscriptionPlan(code='TRIAL30', name='Plan Trial 30 dias', months=1, price_cop=0, max_images=10, max_promotions_month=4)
        db.add(plan)
        db.flush()

    sub = Subscription(
        business_id=business.id,
        plan_id=plan.id,
        status=SubscriptionStatusEnum.trial,
        source='promo_code',
        started_at=datetime.now(UTC),
        expires_at=datetime.now(UTC) + timedelta(days=code.trial_days),
    )
    db.add(sub)
    db.flush()

    db.add(
        PromoCodeRedemption(
            promo_code_id=code.id,
            business_id=business.id,
            user_id=user.id,
            subscription_id=sub.id,
        )
    )

    queue_notification(
        db,
        user_id=user.id,
        business_id=business.id,
        notification_type='subscription.trial_activated',
        subject='Codigo promocional activado',
        body='Tu codigo promocional fue activado correctamente.',
        payload={'subscription_id': str(sub.id)},
    )
    log_action(db, actor_user_id=user.id, action='subscription_activate_code', entity_type='subscription', entity_id=str(sub.id))
    db.commit()
    return MessageResponse(message='Codigo activado correctamente')


def _create_pending_subscription_and_receipt(
    db: Session,
    *,
    user: User,
    business: Business,
    plan: SubscriptionPlan,
    payment_method: str,
    notes: str,
    amount_cop: int,
    support_file_path: str,
) -> PaymentReceipt:
    sub = Subscription(
        business_id=business.id,
        plan_id=plan.id,
        status=SubscriptionStatusEnum.pending,
        source='manual_payment',
        started_at=datetime.now(UTC),
        expires_at=datetime.now(UTC) + timedelta(days=30 * max(plan.months, 1)),
    )
    db.add(sub)
    db.flush()

    receipt = PaymentReceipt(
        business_id=business.id,
        subscription_id=sub.id,
        plan_id=plan.id,
        amount_cop=amount_cop,
        payment_method=payment_method,
        support_file_path=support_file_path,
        notes=notes,
        status=ReceiptStatusEnum.pending,
    )
    db.add(receipt)

    queue_notification(
        db,
        user_id=user.id,
        business_id=business.id,
        notification_type='payment.receipt_submitted',
        subject='Recaudo recibido',
        body='Tu solicitud fue enviada y esta pendiente de aprobacion.',
        payload={'receipt_id': str(receipt.id)},
    )
    log_action(db, actor_user_id=user.id, action='payment_receipt_submit', entity_type='payment_receipt', entity_id=str(receipt.id))
    return receipt


@router.post('/subscriptions/upgrade', response_model=ReceiptOut)
def upgrade_subscription(payload: SubscriptionUpgradeIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ReceiptOut:
    business = _ensure_business(db, user)
    plan = db.get(SubscriptionPlan, payload.plan_id)
    if not plan or not plan.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Plan no existe')

    receipt = _create_pending_subscription_and_receipt(
        db,
        user=user,
        business=business,
        plan=plan,
        payment_method=payload.payment_method,
        notes=payload.notes,
        amount_cop=plan.price_cop,
        support_file_path='',
    )
    db.commit()
    db.refresh(receipt)
    return ReceiptOut(
        id=receipt.id,
        business_id=receipt.business_id,
        plan_id=receipt.plan_id,
        amount_cop=receipt.amount_cop,
        payment_method=receipt.payment_method,
        support_file_path=receipt.support_file_path,
        notes=receipt.notes,
        status=receipt.status.value,
        submitted_at=receipt.submitted_at,
        decided_at=receipt.decided_at,
        rejection_reason=receipt.rejection_reason,
    )


@router.post('/payments/receipts', response_model=ReceiptOut)
async def submit_payment_receipt(
    plan_id: UUID = Form(...),
    amount_cop: int = Form(...),
    payment_method: str = Form(...),
    notes: str = Form(default=''),
    support_file: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ReceiptOut:
    business = _ensure_business(db, user)
    plan = db.get(SubscriptionPlan, plan_id)
    if not plan or not plan.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Plan no existe')

    support_file_path = ''
    if support_file:
        ext = Path(support_file.filename or '').suffix.lower() or '.bin'
        settings = get_settings()
        folder = settings.upload_path / 'receipts' / str(business.id)
        folder.mkdir(parents=True, exist_ok=True)
        name = f'{uuid4().hex}{ext}'
        target = folder / name
        target.write_bytes(await support_file.read())
        support_file_path = str(Path('uploads') / 'receipts' / str(business.id) / name).replace('\\', '/')

    receipt = _create_pending_subscription_and_receipt(
        db,
        user=user,
        business=business,
        plan=plan,
        payment_method=payment_method,
        notes=notes,
        amount_cop=amount_cop,
        support_file_path=support_file_path,
    )
    db.commit()
    db.refresh(receipt)
    return ReceiptOut(
        id=receipt.id,
        business_id=receipt.business_id,
        plan_id=receipt.plan_id,
        amount_cop=receipt.amount_cop,
        payment_method=receipt.payment_method,
        support_file_path=receipt.support_file_path,
        notes=receipt.notes,
        status=receipt.status.value,
        submitted_at=receipt.submitted_at,
        decided_at=receipt.decided_at,
        rejection_reason=receipt.rejection_reason,
    )
