import PizZip from 'pizzip';
import { supabase } from '@/integrations/supabase/client';
import { uploadContentImage } from './content-media';

export async function importWordLetterhead(file: File) {
  if (!file.name.toLowerCase().endsWith('.docx') || file.size > 10 * 1024 * 1024) throw new Error('Gunakan file Word .docx, maksimal 10 MB.');
  const buffer = await file.arrayBuffer();
  const zip = new PizZip(buffer);
  if (!zip.file('word/document.xml')) throw new Error('File Word tidak dapat dibaca.');
  const header = Object.keys(zip.files).filter(name => /^word\/header\d+\.xml$/.test(name)).sort()[0];
  if (header) {
    const part = zip.file(header);
    if (part) {
      const xml = part.asText().replace(/<w:hdr\b([^>]*)>/, '<w:document$1><w:body>').replace('</w:hdr>', '</w:body></w:document>');
      zip.file('word/document.xml', xml);
      const rels = zip.file(`word/_rels/${header.split('/').pop()}.rels`);
      zip.file('word/_rels/document.xml.rels', rels?.asText() ?? '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
    }
  }
  const mammoth = (await import('mammoth/mammoth.browser')).default;
  const result = await mammoth.convertToHtml({ arrayBuffer: zip.generate({ type: 'arraybuffer' }) }, {
    externalFileAccess: false,
    convertImage: mammoth.images.imgElement(async image => {
      const bytes = await image.readAsArrayBuffer();
      const extension = image.contentType === 'image/png' ? 'png' : image.contentType === 'image/jpeg' ? 'jpg' : 'webp';
      return { src: await uploadContentImage(new File([bytes], `kop.${extension}`, { type: image.contentType }), 'home') };
    }),
  });
  if (!result.value.trim()) throw new Error('Kop tidak ditemukan dalam file Word.');
  const path = `${crypto.randomUUID()}.docx`;
  const { error } = await supabase.storage.from('letter-templates').upload(path, file, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  if (error) throw new Error('Template Word belum dapat diunggah.');
  return { template_html: result.value, template_name: file.name, template_path: path };
}