-- User confirmed: Puissance = SB Puissance; the old .50 = Impulse Mk. IV.
-- Preserve their product IDs and familiar names; MK26 is a separate, new product.
-- Base prices are equal for both payment methods. The existing black-money washing applies once.
-- Re-running this seed cannot duplicate products. It does not change orders, quota settings or existing non-weapon prices.
do $$ declare r record; pid uuid; cid uuid; begin
 perform 1 from public.settings where id=1 for update;
 for r in select * from (values
 ('SB Puissance','Pistola Puissance','Cobre',20,'Cuerpo',7000,'1:0:0','Pistolas'),
 ('MK26',null,'Cobre',22,'Cuerpo',7200,'1:1:0','Pistolas'),
 ('Impulse Mk. IV','Pistola .50','Hierro',20,'Cañón',7300,'1:2:0','Pistolas'),
 ('Vazky VP',null,'Lingote de plata',9,'Cañón',6500,'1:3:0','Pistolas'),
 ('BNG Reserve',null,'Lingote de plata',10,'Cañón',6600,'1:4:0','Pistolas'),
 ('B2001',null,'Metal Chatarra',200,'Empuñadura',7000,'2:0:0','Pistolas'),
 ('D&P 9',null,'Lingote de oro',5,'Empuñadura',6800,'2:1:0','Pistolas'),
 ('Pistola de cerámica',null,'Hierro',20,'Empuñadura',7200,'2:2:0','Pistolas'),
 ('SF 92',null,'Metal Chatarra',185,'Cañón',7000,'2:3:0','Pistolas'),
 ('SM202',null,'Metal Chatarra',250,'Cuerpo',7000,'2:4:0','Pistolas'),
 ('SM500',null,'Acero',185,'Empuñadura',7300,'2:4:1','Pistolas'),
 ('Revólver de doble acción',null,'Lingote de oro',7,'Cuerpo',7500,'3:0:0','Pistolas'),
 ('Seafarer 1853',null,'Goma',250,'Cañón',7500,'3:0:1','Pistolas'),
 ('Cargador de SB Puissance','Cargador Puissance','',0,'',500,'1:0:1','Cargadores'),
 ('Cargador de MK26',null,'',0,'',500,'1:1:1','Cargadores'),
 ('Cargador de Impulse Mk. IV','Cargador .50','',0,'',500,'1:2:1','Cargadores'),
 ('Cargador de Vazky VP',null,'',0,'',500,'1:3:1','Cargadores'),
 ('Cargador de BNG Reserve',null,'',0,'',500,'1:4:1','Cargadores'),
 ('Cargador de B2001',null,'',0,'',500,'2:0:1','Cargadores'),
 ('Cargador de D&P 9',null,'',0,'',500,'2:1:1','Cargadores'),
 ('Cargador de Pistola de cerámica',null,'',0,'',500,'2:2:1','Cargadores'),
 ('Cargador de SF 92',null,'',0,'',500,'2:3:1','Cargadores')
 ) v(name,legacy_name,material,material_qty,part,price,photo,category) loop
   select id into cid from public.categories where name=r.category order by id limit 1;
   if cid is null then raise exception 'Falta la categoría %.',r.category; end if;
   select id into pid from public.products where name=r.name or name=r.legacy_name order by case when name=r.legacy_name then 0 else 1 end,created_at limit 1;
   if pid is null then
     insert into public.products(name,category_id) values(r.name,cid) returning id into pid;
   end if;
   update public.products set material_name=r.material,material_quantity=r.material_qty,part_name=r.part,part_quantity=case when r.part='' then 0 else 1 end,image_path='catalog:'||r.photo where id=pid;
   insert into public.prices(product_id,white,black) values(pid,r.price,r.price)
   on conflict(product_id) do update set white=excluded.white,black=excluded.black;
 end loop;
end $$;
