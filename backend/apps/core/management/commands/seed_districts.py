from django.core.management.base import BaseCommand
from django.utils.text import slugify

from apps.core.models import District

# (name, Telugu name, approx. HQ latitude, longitude). AP has 28 districts after Polavaram and Markapuram
# were formed on 31 Dec 2025; Telangana has 33. Edit in the admin if districts are reorganised again.
AP = [
    ("Srikakulam", "శ్రీకాకుళం", 18.2949, 83.8938),
    ("Parvathipuram Manyam", "పార్వతీపురం మన్యం", 18.7833, 83.4256),
    ("Vizianagaram", "విజయనగరం", 18.1067, 83.3956),
    ("Visakhapatnam", "విశాఖపట్నం", 17.6868, 83.2185),
    ("Alluri Sitharama Raju", "అల్లూరి సీతారామరాజు", 18.0700, 82.6800),
    ("Anakapalli", "అనకాపల్లి", 17.6913, 83.0037),
    ("Kakinada", "కాకినాడ", 16.9891, 82.2475),
    ("East Godavari", "తూర్పు గోదావరి", 17.0005, 81.8040),
    ("Dr. B.R. Ambedkar Konaseema", "డా. బి.ఆర్. అంబేద్కర్ కోనసీమ", 16.5770, 82.0016),
    ("Eluru", "ఏలూరు", 16.7107, 81.0952),
    ("West Godavari", "పశ్చిమ గోదావరి", 16.5449, 81.5212),
    ("NTR", "ఎన్టీఆర్", 16.5062, 80.6480),
    ("Krishna", "కృష్ణా", 16.1875, 81.1389),
    ("Palnadu", "పల్నాడు", 16.2350, 80.0480),
    ("Guntur", "గుంటూరు", 16.3067, 80.4365),
    ("Bapatla", "బాపట్ల", 15.9049, 80.4675),
    ("Prakasam", "ప్రకాశం", 15.5057, 80.0499),
    ("Markapuram", "మార్కాపురం", 15.7350, 79.2700),
    ("Sri Potti Sriramulu Nellore", "శ్రీ పొట్టి శ్రీరాములు నెల్లూరు", 14.4426, 79.9865),
    ("Kurnool", "కర్నూలు", 15.8281, 78.0373),
    ("Nandyal", "నంద్యాల", 15.4786, 78.4836),
    ("Anantapur", "అనంతపురం", 14.6819, 77.6006),
    ("Sri Sathya Sai", "శ్రీ సత్యసాయి", 14.1650, 77.8100),
    ("YSR Kadapa", "వైఎస్ఆర్ కడప", 14.4673, 78.8242),
    ("Annamayya", "అన్నమయ్య", 14.0500, 78.7500),
    ("Tirupati", "తిరుపతి", 13.6288, 79.4192),
    ("Chittoor", "చిత్తూరు", 13.2172, 79.1003),
    ("Polavaram", "పోలవరం", 17.4700, 81.8000),
]

TS = [
    ("Adilabad", "ఆదిలాబాద్", 19.6641, 78.5320),
    ("Bhadradri Kothagudem", "భద్రాద్రి కొత్తగూడెం", 17.5500, 80.6200),
    ("Hanumakonda", "హనుమకొండ", 18.0072, 79.5584),
    ("Hyderabad", "హైదరాబాద్", 17.3850, 78.4867),
    ("Jagtial", "జగిత్యాల", 18.7940, 78.9120),
    ("Jangaon", "జనగాం", 17.7230, 79.1520),
    ("Jayashankar Bhupalpally", "జయశంకర్ భూపాలపల్లి", 18.4300, 79.8600),
    ("Jogulamba Gadwal", "జోగులాంబ గద్వాల", 16.2340, 77.8000),
    ("Kamareddy", "కామారెడ్డి", 18.3200, 78.3400),
    ("Karimnagar", "కరీంనగర్", 18.4386, 79.1288),
    ("Khammam", "ఖమ్మం", 17.2473, 80.1514),
    ("Kumuram Bheem Asifabad", "కుమురం భీం ఆసిఫాబాద్", 19.3600, 79.2800),
    ("Mahabubabad", "మహబూబాబాద్", 17.6000, 80.0000),
    ("Mahabubnagar", "మహబూబ్‌నగర్", 16.7488, 78.0035),
    ("Mancherial", "మంచిర్యాల", 18.8700, 79.4300),
    ("Medak", "మెదక్", 18.0450, 78.2600),
    ("Medchal-Malkajgiri", "మేడ్చల్-మల్కాజ్‌గిరి", 17.6297, 78.4814),
    ("Mulugu", "ములుగు", 18.1900, 79.9400),
    ("Nagarkurnool", "నాగర్‌కర్నూల్", 16.4800, 78.3100),
    ("Nalgonda", "నల్గొండ", 17.0575, 79.2671),
    ("Narayanpet", "నారాయణపేట", 16.7400, 77.5000),
    ("Nirmal", "నిర్మల్", 19.0960, 78.3440),
    ("Nizamabad", "నిజామాబాద్", 18.6725, 78.0941),
    ("Peddapalli", "పెద్దపల్లి", 18.6150, 79.3830),
    ("Rajanna Sircilla", "రాజన్న సిరిసిల్ల", 18.3870, 78.8100),
    ("Rangareddy", "రంగారెడ్డి", 17.2300, 78.2600),
    ("Sangareddy", "సంగారెడ్డి", 17.6247, 78.0865),
    ("Siddipet", "సిద్దిపేట", 18.1018, 78.8520),
    ("Suryapet", "సూర్యాపేట", 17.1400, 79.6200),
    ("Vikarabad", "వికారాబాద్", 17.3380, 77.9040),
    ("Wanaparthy", "వనపర్తి", 16.3600, 78.0600),
    ("Warangal", "వరంగల్", 17.9689, 79.5941),
    ("Yadadri Bhuvanagiri", "యాదాద్రి భువనగిరి", 17.5100, 78.8900),
]


class Command(BaseCommand):
    help = "Create or update the districts of Andhra Pradesh and Telangana."

    def handle(self, *args, **options):
        created = 0
        for state, rows in (("AP", AP), ("TS", TS)):
            for name, name_te, lat, lng in rows:
                _, was_created = District.objects.update_or_create(
                    state=state, name=name,
                    defaults={"name_te": name_te, "lat": lat, "lng": lng, "slug": slugify(f"{name}-{state}")},
                )
                created += was_created
        self.stdout.write(self.style.SUCCESS(f"Districts ready: {District.objects.count()} ({created} new)"))
