# Remakes the unlock-311 fixtures: pip install pikepdf; python3 make.py (run in this folder).
# chrome*.pdf were printed by Chromium (Playwright page.pdf) and encrypted with pikepdf the same way.
import pikepdf
from pikepdf import Pdf, Name, Dictionary, Array, String, Encryption, Permissions
pdf = Pdf.new()
font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
for i in range(2):
    cs = f"BT /F1 18 Tf 72 720 Td (TNG eWallet Transaction History page {i+1}) Tj 0 -30 Td (Amount RM 12.50 Ref ABC{i}123) Tj ET".encode()
    page = pdf.add_blank_page(page_size=(612,792))
    page.obj.Resources = Dictionary(Font=Dictionary(F1=font))
    page.obj.Contents = pdf.make_stream(cs)
    page.obj.Annots = pdf.make_indirect(Array([pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=[72,710,300,740], Border=[0,0,0], A=Dictionary(S=Name.URI, URI=String("https://example.com/tng"))))]))
pdf.docinfo[Name.Title] = String("Statement 测试")
pdf.save('plain.pdf')
cfgs = {
 'rc4-40': dict(R=2, metadata=False, aes=False), 'rc4-128': dict(R=3, metadata=False, aes=False), 'aes128': dict(R=4, aes=True), 'aes256': dict(R=6, aes=True),
 'aes128-nometa': dict(R=4, aes=True, metadata=False),
}
for name, c in cfgs.items():
    for osm in ('disable','generate'):
        p = Pdf.open('plain.pdf')
        p.save(f'{name}-{osm}.pdf', encryption=Encryption(user='1234', owner='own99', **c), object_stream_mode=getattr(pikepdf.ObjectStreamMode, osm))
p = Pdf.open('plain.pdf'); p.save('owneronly-aes256.pdf', encryption=Encryption(user='', owner='own99', R=6, allow=Permissions(extract=False)), object_stream_mode=pikepdf.ObjectStreamMode.generate)
p = Pdf.open('plain.pdf'); p.save('other-pw.pdf', encryption=Encryption(user='9999', owner='9999', R=4, aes=True))
print('done')
