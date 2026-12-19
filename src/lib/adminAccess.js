/**
 * One admin check shared by the login page and the dashboard guard, so the
 * two can never disagree (a mismatch used to bounce allowlisted admins in a
 * silent loop).
 *
 * Allowed: a verified email that is in admin_emails, or an account listed in
 * admins by user id.
 */
export async function adminCheck(supabase, user) {
  if (!user) return { state: 'no_user' }
  if (!user.email_confirmed_at) return { state: 'unverified' }
  const email = (user.email ?? '').toLowerCase()

  const { data: byId, error: idError } = await supabase
    .from('admins').select('user_id').eq('user_id', user.id).maybeSingle()
  if (idError) return { state: 'check_failed', detail: idError.message }
  if (byId) return { state: 'ok' }
  if (!email) return { state: 'denied' }

  const { data: byEmail, error: emailError } = await supabase
    .from('admin_emails').select('email').eq('email', email).maybeSingle()
  if (emailError) return { state: 'check_failed', detail: emailError.message }
  return byEmail ? { state: 'ok' } : { state: 'denied', email }
}

/** Human message for a failed check, used by the login page. */
export function adminDeniedMessage(result) {
  switch (result?.state) {
    case 'unverified':
      return 'الإيميل مش متفعل عند مقدم الخدمة. فعّله الأول.'
    case 'denied':
      return `الإيميل ${result.email ?? ''} مش موجود في قائمة المسموح لهم. اطلب من صاحب المتجر يضيفه.`
    case 'check_failed':
      return `تعذر التحقق من الصلاحية: ${result.detail ?? 'خطأ غير معروف'}`
    case 'no_user':
      return 'لم يتم استلام جلسة من جوجل. جرّب الدخول مرة أخرى.'
    default:
      return ''
  }
}
