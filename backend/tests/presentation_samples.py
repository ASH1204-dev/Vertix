from io import BytesIO
from reportlab.pdfgen.canvas import Canvas
from PIL import Image,ImageDraw,ImageFont
from reportlab.lib.utils import ImageReader

samples={
'academic': ['Water and the atmosphere\nEvaporation moves water from the surface to the air. Transpiration releases water from plants.', 'Cloud formation\nWater vapour condenses into droplets when air cools. Droplets gather in clouds.'],
'research':['Methods\nThe synthetic study compared shaded and unshaded plots under the same watering schedule.', 'Findings\nThe shaded plots retained more soil moisture in this small sample. The experiment cannot establish a regional trend.'],
'math':['Constant speed\nDistance equals speed multiplied by time.\nd = v * t\nA cyclist travels at constant speed. Use consistent units for speed and time.'],
'scan':['Lecture on photosynthesis\nLeaves absorb sunlight.\nPlants use water and carbon dioxide to make sugars.'],
'business':['Solar energy at three sites\nThe pilot measured rooftop solar generation during June. All sites used the same meter model.',
'June output by site\nNorth 420 kWh\nCentral 680 kWh\nSouth 510 kWh\nThe central array produced the most electricity during June.',
'Maintenance priorities\nInspect the north array for shading before adding panels. Compare the meter logs after cleaning.']}
def fixture(name):
    buf=BytesIO()
    pdf=Canvas(buf,pagesize=(900,640))
    for p,text in enumerate(samples[name]):
        if name=='scan':
            im=Image.new('RGB',(1600,960),'white')
            ImageDraw.Draw(im).multiline_text((65,140),text,font=ImageFont.truetype('DejaVuSans.ttf',46) if __import__('os').name!='nt' else ImageFont.truetype('arial.ttf',46),fill='black',spacing=40)
            pdf.drawImage(ImageReader(im),0,40,900,540)
        else:
            for i,line in enumerate(text.splitlines()):
                pdf.setFont('Helvetica-Bold' if not i else 'Helvetica',24 if not i else 13)
                pdf.drawString(36,590-i*32,line)
            if name=='business' and p==0:
                im=Image.new('RGB',(850,650),'#a6cddb')
                draw=ImageDraw.Draw(im)
                draw.ellipse((565,40,754,229),fill='#ffde82')
                for y,c in [(380,'#627b62'),(460,'#2f543e')]:
                    draw.polygon([(0,y),(310,y-120),(520,y+10),(850,y-90),(850,650),(0,650)],fill=c)
                for i in range(3):
                    x=75+i*239
                    draw.line((x+115,410,x+115,613),fill='#19242d',width=18)
                    for k in range(7):
                        for j in range(5):
                            xx=x+j*44+(6-k)*7
                            yy=335+k*32
                            draw.polygon([(xx,yy),(xx+42,yy),(xx+35,yy+30),(xx-7,yy+30)],fill='#184163',outline='#b1d4ec',width=2)
                pdf.drawImage(ImageReader(im),36,65,510,390)
        pdf.showPage()
    pdf.save()
    return buf.getvalue()
