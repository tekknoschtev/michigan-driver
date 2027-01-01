[out:json][timeout:120][bbox:42.7160,-84.4980,42.7375,-84.4640];
(
 way[highway]; way[building]; relation[building];
 way["building:part"];
 way[natural=water]; relation[natural=water]; way[waterway];
 way[natural=wood]; way[landuse]; way[leisure]; relation[leisure];
 way[amenity=parking]; way[railway=rail]; node[natural=tree];
 node[man_made=tower]; way[man_made=tower];
);
out body geom;
