# Crafteo

La banda entrega el importe en dinero, los materiales y las partes. Cada producto permite editar el material, su cantidad por unidad, la parte y su cantidad desde **Productos → Editar**. Las cantidades se multiplican por las unidades del pedido y se agrupan por recurso en el resumen, el comprobante y los reportes. Los CSV incluyen los requisitos por pedido; los Excel también incluyen una hoja **Materiales y partes**.

Cada producto tiene un único precio en blanco. El pedido suma cantidades × precios blancos y, si el pago es Negro, agrega el lavado configurado una sola vez sobre ese subtotal. No se configura un precio negro por producto. Por ejemplo, un subtotal blanco de $10.000 con lavado del 40% se cobra a $14.000 en Negro. El redondeo se realiza una sola vez sobre el total del pedido. No modifica las cantidades de materiales ni de partes. Los cargadores tienen precio base de $500.

Se conservan los nombres y los identificadores de los artículos anteriores: **Pistola Puissance** corresponde a SB Puissance; **Pistola .50** corresponde a Impulse Mk. IV. MK26 es otro artículo. También se reutilizan los dos cargadores anteriores. El catálogo queda con 13 armas crafteables, 9 cargadores y los 3 artículos anteriores de balas, chaleco y placa. Las categorías y sus límites configurados se conservan.

Las ventas nuevas guardan una copia de la receta y del precio. Modificar el catálogo no cambia los comprobantes anteriores. Editar una venta conserva su receta original; duplicarla usa la receta vigente. Las ventas anteriores a esta actualización no reciben requisitos retroactivos. Los operadores pueden consultar y vender; solamente los administradores pueden modificar recetas.

Las miniaturas usan los PNG originales de 100 × 100 píxeles proporcionados por el usuario. D&P 9 usa el modelo WEAPON_DP9; los nueve cargadores comparten cargador_pistol.png. Las imágenes se reutilizan desde la caché del navegador sin solicitar una URL firmada por artículo. Las fotografías subidas manualmente mantienen el sistema privado de Storage.

## Despliegue y reversión

1. Aplicar `crafting_requirements`: agrega campos con valores vacíos y mantiene la autorización y auditoría existentes.
2. Publicar el frontend y verificar su despliegue.
3. Aplicar `crafting_catalog`: actualiza los precios y las recetas indicadas e incorpora los artículos nuevos sin duplicar los existentes.

Una página anterior debe actualizarse antes de guardar pedidos con recetas. El servidor lo exige mediante `crafting_version`, sin confiar en cantidades de materiales enviadas por el navegador.

Para revertir una publicación, mantener los campos de las recetas y las copias guardadas en las ventas. No eliminar columnas ni restaurar una base vacía. El catálogo se puede corregir desde la administración; los precios e imágenes previos a esta actualización se conservan en la copia local privada de trabajo. Una versión del frontend anterior a crafteo requiere adaptar su guardado antes de volver a habilitar ventas de armas.

Las pruebas SQL se ejecutan en PGlite, con transacciones de prueba que terminan en `ROLLBACK`. No ejecutar `tests/invariants.sql` contra producción: incluye precios originales de prueba que ya no representan el catálogo actual.
