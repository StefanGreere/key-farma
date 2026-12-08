[out:json][timeout:90];

area["boundary"="administrative"]["admin_level"="4"]["name"="București"]->.buc;

nwr["amenity"="pharmacy"](area.buc);

out center tags;