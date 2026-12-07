import { rest } from './supabase-rest.mjs';

export async function resolveBuyer(userId, { studentId, childId }) {
  const profiles = await rest(`profiles?id=eq.${userId}&select=id,role`);
  const role = profiles?.[0]?.role;
  if (!role) throw new Error('Профиль не найден.');
  if (role === 'teacher') throw new Error('Преподаватель не оплачивает занятия в этом разделе.');

  if (childId) {
    const children = await rest(`family_children?id=eq.${childId}&select=id,parent_id,status,linked_student_id,full_name`);
    const child = children?.[0];
    if (!child || child.status !== 'confirmed') throw new Error('Ребёнок ещё не подтверждён школой.');
    if (role === 'parent' && child.parent_id !== userId) throw new Error('Это не ваш ребёнок.');
    if (role === 'student') throw new Error('Ученик оплачивает только свои занятия.');
    return { role, studentId: child.linked_student_id || null, childId, childName: child.full_name };
  }

  const target = studentId || userId;
  if (role === 'student' && target !== userId) throw new Error('Можно оплатить только свои занятия.');
  if (role === 'parent') {
    const links = await rest(`student_guardians?guardian_id=eq.${userId}&student_id=eq.${target}&select=student_id`);
    if (!links?.length) throw new Error('Этот ученик не связан с вашим аккаунтом.');
  }
  return { role, studentId: target, childId: null };
}

export async function loadPackage(packageId) {
  if (!packageId) return null;
  const rows = await rest(`teacher_packages?id=eq.${packageId}&select=*`);
  return rows?.[0] || null;
}

export function assertPackageAudience(pkg, buyer, teacherId) {
  if (!pkg) return;
  if (!pkg.is_active) throw new Error('Этот пакет выключен.');
  if (pkg.teacher_id !== teacherId) throw new Error('Пакет другого преподавателя.');
  if (pkg.student_id && pkg.student_id !== buyer.studentId) throw new Error('Пакет предназначен другому ученику.');
  if (pkg.child_id && pkg.child_id !== buyer.childId) throw new Error('Пакет предназначен другому ребёнку.');
}
