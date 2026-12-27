import { fileTypeFromBuffer } from 'file-type';
import { ownerTag } from '@/lib/storage/owner';
import { objects } from '@/lib/storage/r2';
import { photoReference } from '@/lib/storage/photos';
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const MAX_SIZE = 2 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = createSupabaseAdmin();
    const { data: profile } = await supabase
      .from('users')
      .select('role, school_id, is_active')
      .eq('id', userId)
      .maybeSingle();

    if (!profile || profile.is_active === false) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!profile.school_id) {
      return NextResponse.json({ error: 'No school associated' }, { status: 403 });
    }

    // Only staff may upload photos — students must not be able to write to storage.
    if (!['ADMIN', 'CLASS_TEACHER', 'SUBJECT_TEACHER'].includes(profile.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json({ error: 'Invalid file type. Allowed: JPEG, PNG, GIF, WebP' }, { status: 400 });
    }

    if (file.size > MAX_SIZE) {
      return NextResponse.json({ error: 'File too large. Maximum size is 2MB' }, { status: 400 });
    }

    const ext = file.type.split('/')[1] || 'jpg';
    const timestamp = crypto.randomUUID();
    const fileName = `${profile.school_id}/${timestamp}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    if ((await fileTypeFromBuffer(buffer))?.mime !== file.type)
      return NextResponse.json({ error: 'Invalid photo.' }, { status: 400 });
    if (process.env.R2_PHOTOS === 'true') {
      const key = profile.school_id + '/' + ownerTag(userId) + '_' + timestamp + '.' + ext;
      await objects('photos').put(key, buffer, file.type);
      return NextResponse.json({ success: true, url: photoReference(key) });
    }
    const { error: uploadError } = await supabase.storage
      .from('photos')
      .upload(fileName, buffer, { contentType: file.type, upsert: false });

    if (uploadError) {
      return NextResponse.json({ error: `Upload failed: ${uploadError.message}` }, { status: 500 });
    }

    const { data: publicUrlData } = supabase.storage.from('photos').getPublicUrl(fileName);

    return NextResponse.json({ success: true, url: publicUrlData.publicUrl });
  } catch {
    const message = 'Photo upload failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
