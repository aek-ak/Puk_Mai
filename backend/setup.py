"""Validated, audited registration of real areas, members, plots and inputs."""
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import Field, model_validator

from backend.domain import StrictModel
from backend.ics import fail, uid, now


class AreaInput(StrictModel):
    name: str = Field(min_length=2,max_length=120)


class MemberInput(StrictModel):
    name: str = Field(min_length=2,max_length=120)
    code: str = Field(min_length=2,max_length=50,pattern=r'^[A-Za-z0-9_-]+$')
    area_id: str


class PlotInput(StrictModel):
    member_id: str
    name: str = Field(min_length=2,max_length=120)
    area: float = Field(gt=0,le=100000)
    crop: str = Field(min_length=2,max_length=120)
    standard: Literal['T1','T2','Organic'] = 'T1'
    cycle_name: str = Field(min_length=2,max_length=120)
    starts_on: date
    ends_on: date
    expected_yield_kg: float = Field(ge=0,le=100000000)
    standard_reason: str = Field(default='',max_length=1500)

    @model_validator(mode='after')
    def dates(self):
        if self.ends_on<self.starts_on:
            raise ValueError('วันสิ้นสุดต้องไม่ก่อนวันเริ่ม')
        if self.standard=='Organic' and len(self.standard_reason.strip())<10:
            raise ValueError('ต้องอ้างอิงหลักฐานสถานะแปลง Organic')
        return self


class RegistryInput(StrictModel):
    name: str = Field(min_length=2,max_length=150)
    code: str = Field(min_length=2,max_length=50,pattern=r'^[A-Za-z0-9_-]+$')
    category: Literal['seed','fertilizer','ferment','other','receiving_point']
    formula: str = Field(default='',max_length=2000)
    source: str = Field(min_length=2,max_length=300)
    allowed_units: list[str] = Field(min_length=1,max_length=5)


def setup_router(ics):
    router=APIRouter(prefix='/api/admin');auth=Depends(ics.current_user)

    @router.post('/areas')
    def area(body:AreaInput,request:Request,user=auth):
        ics.accounts.admin(request,user)
        with ics.transaction() as c:
            obj=ics.put(c,'area',{'id':'area-'+uid(),'name':body.name,'demo':False},user,'created')
            # The account administrator who creates a new area manages it initially.
            old=ics.get(c,'user',user['id'])
            ics.put(c,'user',{**old,'areas':list(dict.fromkeys([*old['areas'],obj['id']]))},user,'area_granted',old=old)
            return obj

    @router.post('/members')
    def member(body:MemberInput,user=auth):
        ics.role(user,'manager')
        with ics.transaction() as c:
            ics.get(c,'area',body.area_id)
            ics.scope(user,{'area_id':body.area_id})
            if any(m['code'].casefold()==body.code.casefold() for m in ics.all(c,'member')):fail(409,'รหัสสมาชิกนี้มีแล้ว')
            return ics.put(c,'member',{'id':'member-'+uid(),**body.model_dump(),'demo':False},user,'created')

    @router.post('/plots')
    def plot(body:PlotInput,user=auth):
        ics.role(user,'manager')
        with ics.transaction() as c:
            member=ics.get(c,'member',body.member_id);ics.scope(user,member)
            plot_id='plot-'+uid();cycle_id='cycle-'+uid()
            cycle={'id':cycle_id,'plot_id':plot_id,'member_id':member['id'],'area_id':member['area_id'],'crop':body.crop,'standard':body.standard,'name':body.cycle_name,'starts_on':body.starts_on.isoformat(),'ends_on':body.ends_on.isoformat(),'expected_yield_kg':body.expected_yield_kg,'standard_reason':body.standard_reason,'demo':False}
            ics.put(c,'cycle',cycle,user,'created',body.standard_reason)
            return ics.put(c,'plot',{'id':plot_id,'member_id':member['id'],'area_id':member['area_id'],'name':body.name,'area':body.area,'crop':body.crop,'standard':body.standard,'cycle_id':cycle_id,'cycle':body.cycle_name,'aliases':[],'demo':False},user,'created',body.standard_reason)

    @router.post('/registry')
    def registry(body:RegistryInput,user=auth):
        ics.role(user,'manager')
        with ics.transaction() as c:
            if any(r['code'].casefold()==body.code.casefold() for r in ics.all(c,'registry')):fail(409,'รหัสปัจจัยนี้มีแล้ว')
            obj={'id':'input-'+uid(),**body.model_dump(),'aliases':[],'status':'pending','scope':{},'valid_from':None,'valid_until':None,'conditions':'','reviewer_id':None,'reviewed_at':None,'reason':'รอพิจารณาทะเบียน','evidence':[],'demo':False}
            ics.validate_registry(obj)
            return ics.put(c,'registry',obj,user,'created')

    return router
