-- 016: borra los complejos que el usuario marco para eliminar.
--
-- Lista pedida a mano (ids en COMPLEJO):
--   10, 59, 60, 61, 63, 64, 66, 67, 68, 69, 70, 71, 72, 73, 76, 78,
--   80, 81, 82, 83
-- Son todos de Mendoza (Rivadavia, Junin y San Martin), en su gran
-- parte clubes y polideportivos que ya no se usan como sede.
--
-- Orden a prueba de FKs, igual que 012:
--   1) PARTIDO de esos complejos. El unico afectado hoy es el id 7
--      (sin inscriptos ni mensajes); se borra primero porque
--      PARTIDO.id_complejo es ON DELETE SET NULL: si se borrara el
--      complejo antes, el partido quedaria sin sede. Los hijos
--      USUARIO_PARTIDO, EQUIPO_PARTIDO y MENSAJE_PARTIDO caen solos
--      por ON DELETE CASCADE.
--   2) CANCHA. fk_cancha_complejo es ON DELETE CASCADE, pero se borra
--      explicita para no depender del comportamiento del runner.
--   3) COMPLEJO.
--
-- Las canchas de esos complejos (20) van con ellos. Nada mas depende
-- de COMPLEJO: los equipos de los usuarios y los links de invitacion
-- son entidades propias y no se tocan.
--
-- Idempotente: borrar filas inexistentes no es error ni modifica nada.

DELETE FROM PARTIDO
 WHERE id_complejo IN (10, 59, 60, 61, 63, 64, 66, 67, 68, 69, 70,
                       71, 72, 73, 76, 78, 80, 81, 82, 83);

DELETE FROM CANCHA
 WHERE id_complejo IN (10, 59, 60, 61, 63, 64, 66, 67, 68, 69, 70,
                       71, 72, 73, 76, 78, 80, 81, 82, 83);

DELETE FROM COMPLEJO
 WHERE id_complejo IN (10, 59, 60, 61, 63, 64, 66, 67, 68, 69, 70,
                       71, 72, 73, 76, 78, 80, 81, 82, 83);
