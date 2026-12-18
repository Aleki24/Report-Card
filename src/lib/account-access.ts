/** Account access is independent of classes, academic history and duties. */
type Member = {
    id: string; first_name: string; last_name: string; role: string; is_active: boolean;
    email?: string | null; phone?: string | null; username?: string | null;
};

export function memberIdentity(member: Member) {
    const email = member.email?.toLowerCase().endsWith('.local') ? null : member.email;
    return [email, member.phone, member.username && '@' + member.username].filter(Boolean).join(' · ');
}

export function accessAction(user: Member) {
    const linked = user.id.startsWith('user_');
    const action = user.is_active ? 'stop' : linked ? 'restore' : 'cancel';
    const label = action === 'stop' ? 'Stop access' : action === 'restore' ? 'Restore access' : 'Cancel invite';
    const status = user.is_active ? 'Active' : linked ? 'Access stopped' : 'Not activated';
    const info = action === 'stop'
        ? 'Stops school access and cancels unused codes. Records stay in place. Reassign classes, subjects and duties to the replacement separately.'
        : action === 'restore'
            ? 'This reopens the same login with its existing permissions. Review classes and duties before restoring access.'
            : 'Unused codes will stop working. The profile stays in Users so you can issue a new invite later.';
    const person = [user.first_name + ' ' + user.last_name, memberIdentity(user)].filter(Boolean).join(' · ');
    return { action, label, status, info, person, payload: { user_id: user.id, access_action: action } };
}
