  /* ============================================================
     2b. EPHEMERIS
     Planets: VSOP87A (full series, terms < 150 m pruned) in
     heliocentric ecliptic J2000. Moon: ELP-2000/82 truncated
     (Meeus ch.47) in ecliptic of date, precessed to J2000.
     Other moons: JPL mean elements on the local Laplace (or
     planet-equatorial) plane, Kepler ellipse.
     Positions are pure functions of TT Julian date.
     ============================================================ */

  var J2000 = 2451545.0;
  var TT_MINUS_UTC = 69.184 / 86400.0;
  var OBLIQ_J2000 = 23.439291111 * D2R;
  var DEG = 180 / Math.PI;
  var SIN_E0 = Math.sin(OBLIQ_J2000), COS_E0 = Math.cos(OBLIQ_J2000);
  var EPH_KEYS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
  var EPH_PERIOD_DAYS = [87.969, 224.701, 365.256363, 686.980, 4332.589, 10759.22, 30685.4, 60189.0];

  /* ---- VSOP87A blob: float64 [144 counts][A,B,C triples] ----
     The base64 lives in the page's own <script id="vsop-data">. It is fetched
     through vsopBase64() so this file has exactly one DOM dependency and the
     Node build (dist/ephemeris.mjs) can supply the same bytes from the built
     page instead. decodeVSOP() itself is pure and shared by both. */
  var VSOP = decodeVSOP(vsopBase64());

  function decodeVSOP(txt) {
    var bin = atob(txt), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    var f = new Float64Array(u.buffer);
    var counts = new Int32Array(144), off = 144, map = [];
    for (i = 0; i < 144; i++) counts[i] = f[i];
    for (var p = 0; p < 8; p++) {
      var o = [];
      for (var v = 0; v < 18; v++) {
        var c = counts[p * 18 + v];
        o.push([off, c]);
        off += c * 3;
      }
      map.push(o);
    }
    return { f: f, map: map };
  }

  var _tp = [1, 0, 0, 0, 0, 0];
  function vsopXYZ(p, T, out) {
    var tp = _tp;
    tp[0] = 1; tp[1] = T; tp[2] = T * T; tp[3] = tp[2] * T;
    tp[4] = tp[3] * T; tp[5] = tp[4] * T;
    var m = VSOP.map[p], f = VSOP.f;
    for (var v = 0; v < 3; v++) {
      var s = 0;
      for (var w = 0; w < 6; w++) {
        var o = m[v * 6 + w][0], c = m[v * 6 + w][1];
        if (!c) continue;
        var acc = 0;
        for (var k = 0; k < c; k++, o += 3) {
          acc += f[o] * Math.cos(f[o + 1] + f[o + 2] * T);
        }
        s += acc * tp[w];
      }
      out[v] = s;           /* AU, ecliptic + equinox J2000 */
    }
  }

  /* ---- truncated ELP-2000/82 (Meeus 47.A/47.B) ---- */
var MOON_LR_TABLE=[0,0,1,0,6288774,-20905355,2,0,-1,0,1274027,-3699111,2,0,0,0,658314,-2955968,0,0,2,0,213618,-569925,0,1,0,0,-185116,48888,0,0,0,2,-114332,-3149,2,0,-2,0,58793,246158,2,-1,-1,0,57066,-152138,2,0,1,0,53322,-170733,2,-1,0,0,45758,-204586,0,1,-1,0,-40923,-129620,1,0,0,0,-34720,108743,0,1,1,0,-30383,104755,2,0,0,-2,15327,10321,0,0,1,2,-12528,0,0,0,1,-2,10980,79661,4,0,-1,0,10675,-34782,0,0,3,0,10034,-23210,4,0,-2,0,8548,-21636,2,1,-1,0,-7888,24208,2,1,0,0,-6766,30824,1,0,-1,0,-5163,-8379,1,1,0,0,4987,-16675,2,-1,1,0,4036,-12831,2,0,2,0,3994,-10445,4,0,0,0,3861,-11650,2,0,-3,0,3665,14403,0,1,-2,0,-2689,-7003,2,0,-1,2,-2602,0,2,-1,-2,0,2390,10056,1,0,1,0,-2348,6322,2,-2,0,0,2236,-9884,0,1,2,0,-2120,5751,0,2,0,0,-2069,0,2,-2,-1,0,2048,-4950,2,0,1,-2,-1773,4130,2,0,0,2,-1595,0,4,-1,-1,0,1215,-3958,0,0,2,2,-1110,0,3,0,-1,0,-892,3258,2,1,1,0,-810,2616,4,-1,-2,0,759,-1897,0,2,-1,0,-713,-2117,2,2,-1,0,-700,2354,2,1,-2,0,691,0,2,-1,0,-2,596,0,4,0,1,0,549,-1423,0,0,4,0,537,-1117,4,-1,0,0,520,-1571,1,0,-2,0,-487,-1739,2,1,0,-2,-399,0,0,0,2,-2,-381,-4421,1,1,1,0,351,0,3,0,-2,0,-340,0,4,0,-3,0,330,0,2,-1,2,0,327,0,0,2,1,0,-323,1165,1,1,-1,0,299,0,2,0,3,0,294,0,2,0,-1,-2,0,8752];
var MOON_B_TABLE=[0,0,0,1,5128122,0,0,1,1,280602,0,0,1,-1,277693,2,0,0,-1,173237,2,0,-1,1,55413,2,0,-1,-1,46271,2,0,0,1,32573,0,0,2,1,17198,2,0,1,-1,9266,0,0,2,-1,8822,2,-1,0,-1,8216,2,0,-2,-1,4324,2,0,1,1,4200,2,1,0,-1,-3359,2,-1,-1,1,2463,2,-1,0,1,2211,2,-1,-1,-1,2065,0,1,-1,-1,-1870,4,0,-1,-1,1828,0,1,0,1,-1794,0,0,0,3,-1749,0,1,-1,1,-1565,1,0,0,1,-1491,0,1,1,1,-1475,0,1,1,-1,-1410,0,1,0,-1,-1344,1,0,0,-1,-1335,0,0,3,1,1107,4,0,0,-1,1021,4,0,-1,1,833,0,0,1,-3,777,4,0,-2,1,671,2,0,0,-3,607,2,0,2,-1,596,2,-1,1,-1,491,2,0,-2,1,-451,0,0,3,-1,439,2,0,2,1,422,2,0,-3,-1,421,2,1,-1,1,-366,2,1,0,1,-351,4,0,0,1,331,2,-1,1,1,315,2,-2,0,-1,302,0,0,1,3,-283,2,1,1,-1,-229,1,1,0,-1,223,1,1,0,1,223,0,1,-2,-1,-220,2,1,-1,-1,-220,1,0,1,1,-185,2,-1,-2,-1,181,0,1,2,1,-177,4,0,-2,-1,176,4,-1,-1,-1,166,1,0,1,-1,-164,4,0,1,-1,132,1,0,-1,-1,-119,4,-1,0,-1,115,2,-2,0,1,107];


  function norm360(x) { x %= 360.0; return x < 0 ? x + 360.0 : x; }

  function precessEq(x, y, z, T, out) {
    var zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) / 3600 * D2R;
    var zed  = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) / 3600 * D2R;
    var th   = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) / 3600 * D2R;
    var A = y * Math.cos(zeta) + x * Math.sin(zeta);
    var Bp = x * Math.cos(zeta) - y * Math.sin(zeta);
    var B = Math.cos(th) * Bp - Math.sin(th) * z;
    var C = Math.sin(th) * Bp + Math.cos(th) * z;
    out[0] = B * Math.cos(zed) - A * Math.sin(zed);
    out[1] = B * Math.sin(zed) + A * Math.cos(zed);
    out[2] = C;
  }

  var _moonOut = [0, 0, 0], _moonPre = [0, 0, 0];
  /* geocentric Moon, ecliptic + equinox J2000, metres */
  function lunarGeocentric(jdTT, out) {
    var t = (jdTT - J2000) / 36525.0;
    var Lp = 218.3164477 + (481267.88123421 + (-0.0015786 + (1.0 / 538841.0 - t / 65194000.0) * t) * t) * t;
    var D  = 297.8501921 + (445267.1114034 + (-0.0018819 + (1.0 / 545868.0 - t / 113065000.0) * t) * t) * t;
    var M  = 357.5291092 + (35999.0502909 + (-0.0001536 + t / 24490000.0) * t) * t;
    var Mp = 134.9633964 + (477198.8675055 + (0.0087414 + (1.0 / 69699.0 - t / 14712000.0) * t) * t) * t;
    var F  = 93.2720950 + (483202.0175233 + (-0.0036539 + (-1.0 / 3526000.0 + t / 863310000.0) * t) * t) * t;
    var A1 = 119.75 + 131.849 * t, A2 = 53.09 + 479264.290 * t, A3 = 313.45 + 481266.484 * t;
    var E = 1.0 + (-0.002516 - 0.0000074 * t) * t, E2 = E * E;
    var Lpr = norm360(Lp) * D2R;
    var Dr = norm360(D) * D2R, Mr = norm360(M) * D2R;
    var Mpr = norm360(Mp) * D2R, Fr = norm360(F) * D2R;
    var A1r = norm360(A1) * D2R, A2r = norm360(A2) * D2R, A3r = norm360(A3) * D2R;
    var sl = 0, sr = 0, i, cm, e, arg;
    for (i = 0; i < MOON_LR_TABLE.length; i += 6) {
      cm = MOON_LR_TABLE[i + 1];
      arg = MOON_LR_TABLE[i] * Dr + cm * Mr + MOON_LR_TABLE[i + 2] * Mpr + MOON_LR_TABLE[i + 3] * Fr;
      e = (cm === 1 || cm === -1) ? E : ((cm === 2 || cm === -2) ? E2 : 1.0);
      sl += MOON_LR_TABLE[i + 4] * e * Math.sin(arg);
      sr += MOON_LR_TABLE[i + 5] * e * Math.cos(arg);
    }
    sl += 3958.0 * Math.sin(A1r) + 1962.0 * Math.sin(Lpr - Fr) + 318.0 * Math.sin(A2r);
    var sb = 0;
    for (i = 0; i < MOON_B_TABLE.length; i += 5) {
      cm = MOON_B_TABLE[i + 1];
      arg = MOON_B_TABLE[i] * Dr + cm * Mr + MOON_B_TABLE[i + 2] * Mpr + MOON_B_TABLE[i + 3] * Fr;
      e = (cm === 1 || cm === -1) ? E : ((cm === 2 || cm === -2) ? E2 : 1.0);
      sb += MOON_B_TABLE[i + 4] * e * Math.sin(arg);
    }
    sb += (-2235.0 * Math.sin(Lpr) + 382.0 * Math.sin(A3r)
      + 175.0 * Math.sin(A1r - Fr) + 175.0 * Math.sin(A1r + Fr)
      + 127.0 * Math.sin(Lpr - Mpr) - 115.0 * Math.sin(Lpr + Mpr));

    var lam = (norm360(Lp) + sl / 1e6) * D2R;
    var bet = (sb / 1e6) * D2R;
    var dist = 385000560.0 + sr;    /* sigmar is 0.001 km = 1 m */
    var x = dist * Math.cos(bet) * Math.cos(lam);
    var y = dist * Math.cos(bet) * Math.sin(lam);
    var z = dist * Math.sin(bet);

    /* ecliptic of date -> equatorial of date */
    var eps = (23.439291111 - 0.0130042 * t - 1.64e-7 * t * t + 5.04e-7 * t * t * t) * D2R;
    var ce = Math.cos(eps), se = Math.sin(eps);
    var xe = x, ye = y * ce - z * se, ze = y * se + z * ce;
    /* equatorial of date -> J2000 */
    precessEq(xe, ye, ze, -t, _moonPre);
    /* equatorial J2000 -> ecliptic J2000 */
    out[0] = _moonPre[0];
    out[1] = _moonPre[1] * COS_E0 + _moonPre[2] * SIN_E0;
    out[2] = -_moonPre[1] * SIN_E0 + _moonPre[2] * COS_E0;
  }

  /* ---- JPL mean elements for the non-lunar moons ---- */
var MOON_ELEMS=[{"key":"phobos","parent":"mars","a_m":9375000.0,"e":0.015,"inc_deg":1.1,"node_deg":169.2,"argp_deg":216.3,"M0_deg":133.25819223374128,"n1_deg_year":412310.6217486784,"n2_deg_year2":0.002986178733408451,"poleRA":317.7,"poleDec":52.9,"P_days":0.31891004758094493,"Pw_yr":1.1,"Pnode_yr":2.3,"epochJD":2461379.5},{"key":"deimos","parent":"mars","a_m":23457000.0,"e":0,"inc_deg":1.8,"node_deg":54.3,"argp_deg":0,"M0_deg":229.70860949670896,"n1_deg_year":104155.37656773813,"n2_deg_year2":-0.00019561778753995895,"poleRA":316.6,"poleDec":53.5,"P_days":1.2624408295858314,"Pw_yr":0,"Pnode_yr":56.2,"epochJD":2461379.5},{"key":"io","parent":"jupiter","a_m":421800000.0,"e":0.004,"inc_deg":0.0,"node_deg":0.0,"argp_deg":49.1,"M0_deg":303.4834827333689,"n1_deg_year":74324.32869949844,"n2_deg_year2":-0.0012362069683149457,"poleRA":268.1,"poleDec":64.5,"P_days":1.769138077676137,"Pw_yr":1.333,"Pnode_yr":0.0,"epochJD":2461379.5},{"key":"europa","parent":"jupiter","a_m":671100000.0,"e":0.009,"inc_deg":0.5,"node_deg":184.0,"argp_deg":45.0,"M0_deg":114.12624350027181,"n1_deg_year":37027.09982066881,"n2_deg_year2":0.0006519887829199433,"poleRA":268.1,"poleDec":64.5,"P_days":3.5511827995397383,"Pw_yr":1.394,"Pnode_yr":30.202,"epochJD":2461379.5},{"key":"ganymede","parent":"jupiter","a_m":1070400000.0,"e":0.001,"inc_deg":0.2,"node_deg":58.5,"argp_deg":198.3,"M0_deg":173.65508745075203,"n1_deg_year":18378.51230605156,"n2_deg_year2":-0.00023219938157126307,"poleRA":268.2,"poleDec":64.6,"P_days":7.1545508042402215,"Pw_yr":68.301,"Pnode_yr":137.812,"epochJD":2461379.5},{"key":"callisto","parent":"jupiter","a_m":1882700000.0,"e":0.007,"inc_deg":0.3,"node_deg":309.1,"argp_deg":43.8,"M0_deg":188.4457075088285,"n1_deg_year":7878.842414356768,"n2_deg_year2":7.554306648671627e-06,"poleRA":268.7,"poleDec":64.8,"P_days":16.688999866325528,"Pw_yr":277.921,"Pnode_yr":577.264,"epochJD":2461379.5},{"key":"pan","parent":"saturn","a_m":133584000.0,"e":0.000035,"inc_deg":0.001,"node_deg":0.0,"argp_deg":0.0,"M0_deg":135.695083,"n1_deg_year":228658.091322348,"n2_deg_year2":0.0,"poleRA":40.5793,"poleDec":83.5359,"P_days":0.5750507,"Pw_yr":0.0,"Pnode_yr":0.0,"epochJD":2461379.5},{"key":"mimas","parent":"saturn","a_m":186000000.0,"e":0.02,"inc_deg":1.6,"node_deg":66.2,"argp_deg":160.4,"M0_deg":14.733083272352815,"n1_deg_year":139523.9003074821,"n2_deg_year2":0.110288271214813,"poleRA":40.6,"poleDec":83.5,"P_days":0.9424191820198758,"Pw_yr":0.493,"Pnode_yr":0.986,"epochJD":2461379.5},{"key":"enceladus","parent":"saturn","a_m":238400000.0,"e":0.005,"inc_deg":0.0,"node_deg":0.0,"argp_deg":119.5,"M0_deg":179.60021103639156,"n1_deg_year":95962.82521099783,"n2_deg_year2":0.00025122426450252533,"poleRA":40.6,"poleDec":83.5,"P_days":1.3702180996743996,"Pw_yr":2.916,"Pnode_yr":0.0,"epochJD":2461379.5},{"key":"tethys","parent":"saturn","a_m":295000000.0,"e":0.001,"inc_deg":1.1,"node_deg":273.0,"argp_deg":335.3,"M0_deg":120.6200491359923,"n1_deg_year":69652.3967362009,"n2_deg_year2":-0.004997978801839054,"poleRA":40.6,"poleDec":83.5,"P_days":1.887802949523772,"Pw_yr":0.005,"Pnode_yr":4.982,"epochJD":2461379.5},{"key":"dione","parent":"saturn","a_m":377700000.0,"e":0.002,"inc_deg":0.0,"node_deg":0.0,"argp_deg":116.0,"M0_deg":160.96299387631007,"n1_deg_year":48043.14239369705,"n2_deg_year2":0.000276995706371963,"poleRA":40.6,"poleDec":83.5,"P_days":2.736915061102469,"Pw_yr":11.698,"Pnode_yr":0.0,"epochJD":2461379.5},{"key":"rhea","parent":"saturn","a_m":527200000.0,"e":0.001,"inc_deg":0.3,"node_deg":133.7,"argp_deg":44.3,"M0_deg":225.96139431372285,"n1_deg_year":29106.789585901424,"n2_deg_year2":4.5053777284920216e-05,"poleRA":40.6,"poleDec":83.5,"P_days":4.5175026813568735,"Pw_yr":33.939,"Pnode_yr":35.775,"epochJD":2461379.5},{"key":"titan","parent":"saturn","a_m":1221900000.0,"e":0.029,"inc_deg":0.3,"node_deg":78.6,"argp_deg":78.3,"M0_deg":128.5349748324952,"n1_deg_year":8246.202670125058,"n2_deg_year2":0.0020081723196199164,"poleRA":36.4,"poleDec":84.0,"P_days":15.945521261121986,"Pw_yr":346.68,"Pnode_yr":687.37,"epochJD":2461379.5},{"key":"iapetus","parent":"saturn","a_m":3561700000.0,"e":0.028,"inc_deg":7.6,"node_deg":86.5,"argp_deg":254.5,"M0_deg":208.5321214368596,"n1_deg_year":1657.4790386621316,"n2_deg_year2":-0.0005017293988203164,"poleRA":288.7,"poleDec":78.9,"P_days":79.33131999432999,"Pw_yr":1662.9,"Pnode_yr":3130.302,"epochJD":2461379.5},{"key":"miranda","parent":"uranus","a_m":129846000.0,"e":0.001,"inc_deg":4.4,"node_deg":100.9,"argp_deg":154.8,"M0_deg":79.43558647064492,"n1_deg_year":93026.99278178625,"n2_deg_year2":0.05583926569670439,"poleRA":257.311,"poleDec":-15.175,"P_days":1.4134607178847172,"Pw_yr":8.939,"Pnode_yr":17.787,"epochJD":2461379.5},{"key":"ariel","parent":"uranus","a_m":190929000.0,"e":0.001,"inc_deg":0.0,"node_deg":0.0,"argp_deg":9.6,"M0_deg":330.18628239259124,"n1_deg_year":52170.75524805114,"n2_deg_year2":0.18992791348136961,"poleRA":257.311,"poleDec":-15.175,"P_days":2.520377544369781,"Pw_yr":28.901,"Pnode_yr":0.0,"epochJD":2461379.5},{"key":"umbriel","parent":"uranus","a_m":265986000.0,"e":0.004,"inc_deg":0.1,"node_deg":174.8,"argp_deg":183.4,"M0_deg":259.3625853334088,"n1_deg_year":31724.054641497787,"n2_deg_year2":0.029327224649023265,"poleRA":257.311,"poleDec":-15.175,"P_days":4.144804360158925,"Pw_yr":64.126,"Pnode_yr":129.945,"epochJD":2461379.5},{"key":"titania","parent":"uranus","a_m":436298000.0,"e":0.002,"inc_deg":0.1,"node_deg":29.5,"argp_deg":184.0,"M0_deg":174.63303933345014,"n1_deg_year":15102.340858633397,"n2_deg_year2":0.14847638088394888,"poleRA":257.311,"poleDec":-15.175,"P_days":8.706597290500994,"Pw_yr":579.928,"Pnode_yr":1644.649,"epochJD":2461379.5},{"key":"oberon","parent":"uranus","a_m":583511000.0,"e":0.002,"inc_deg":0.1,"node_deg":76.8,"argp_deg":132.2,"M0_deg":169.03563857148401,"n1_deg_year":9771.13034541253,"n2_deg_year2":0.17606915584474336,"poleRA":257.311,"poleDec":-15.175,"P_days":13.456989657469213,"Pw_yr":158.604,"Pnode_yr":192.798,"epochJD":2461379.5},{"key":"triton","parent":"neptune","a_m":354800000.0,"e":0,"inc_deg":157.3,"node_deg":177.7,"argp_deg":0,"M0_deg":214.216814361047,"n1_deg_year":22374.244912120048,"n2_deg_year2":-0.0006025416078045964,"poleRA":299.36,"poleDec":43.46,"P_days":5.876846370300182,"Pw_yr":675.2,"Pnode_yr":299.4,"epochJD":2461379.5},{"key":"proteus","parent":"neptune","a_m":117700000.0,"e":0.001,"inc_deg":0.6,"node_deg":355.5,"argp_deg":357.2,"M0_deg":171.07748436182737,"n1_deg_year":117159.64859444648,"n2_deg_year2":-8.378038182854652e-05,"poleRA":299.36,"poleDec":43.46,"P_days":1.1223147352989995,"Pw_yr":6.5,"Pnode_yr":13.1,"epochJD":2461379.5}];


  var MOON_EL_BY_KEY = {};
  var _moonBasisTmp = new V3();
  function eqToWorld(x, y, z, out) {
    var ye = y * COS_E0 + z * SIN_E0, ze = -y * SIN_E0 + z * COS_E0;
    out.set(x, ze, -ye);
  }
  function buildMoonBasis(el) {
    var ra = el.poleRA * D2R, dec = el.poleDec * D2R;
    var px = Math.cos(dec) * Math.cos(ra), py = Math.cos(dec) * Math.sin(ra), pz = Math.sin(dec);
    /* n0 = node of the reference plane on the ICRF equator */
    var nx = -py, ny = px, nz = 0;   /* k x p */
    var nn = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nn; ny /= nn; nz /= nn;
    /* m0 = p x n0 */
    var mx = py * nz - pz * ny, my = pz * nx - px * nz, mz = px * ny - py * nx;
    var node = el.node_deg * D2R, inc = el.inc_deg * D2R;
    var cn = Math.cos(node), sn = Math.sin(node), ci = Math.cos(inc), si = Math.sin(inc);
    var Px = cn * nx + sn * mx, Py = cn * ny + sn * my, Pz = cn * nz + sn * mz;
    var Q0x = -sn * nx + cn * mx, Q0y = -sn * ny + cn * my, Q0z = -sn * nz + cn * mz;
    var Qx = ci * Q0x + si * px, Qy = ci * Q0y + si * py, Qz = ci * Q0z + si * pz;
    el._P = new V3(); eqToWorld(Px, Py, Pz, el._P);
    el._Q = new V3(); eqToWorld(Qx, Qy, Qz, el._Q);
    el._p = new V3(); eqToWorld(px, py, pz, el._p);
    MOON_EL_BY_KEY[el.key] = el;
  }
  (function () {
    for (var i = 0; i < MOON_ELEMS.length; i++) buildMoonBasis(MOON_ELEMS[i]);
  })();

  var _rel = [0, 0, 0];
  function moonRelative(el, jdTT, out) {
    var yr = (jdTT - el.epochJD) / 365.25;
    var M = norm360(el.M0_deg + el.n1_deg_year * yr + el.n2_deg_year2 * yr * yr);
    var e = el.e, Mr = M * D2R, E = Mr, k;
    for (k = 0; k < 7; k++) {
      E -= (E - e * Math.sin(E) - Mr) / (1 - e * Math.cos(E));
    }
    var nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    var r = el.a_m * (1 - e * Math.cos(E));
    var u = el.argp_deg * D2R + nu, cu = Math.cos(u), su = Math.sin(u);
    out[0] = r * (cu * el._P.x + su * el._Q.x);
    out[1] = r * (cu * el._P.y + su * el._Q.y);
    out[2] = r * (cu * el._P.z + su * el._Q.z);
  }

  /* world map (ecliptic J2000, +Y = north ecliptic, metres) */
  var MOON_WORLDS = {};
  (function () {
    for (var i = 0; i < MOON_ELEMS.length; i++) MOON_WORLDS[MOON_ELEMS[i].key] = new V3();
  })();
  var WORLD = {
    sun: sunWorld, mercury: mercuryWorld, venus: venusWorld, earth: earthWorld,
    mars: marsWorld, jupiter: jupiterWorld, saturn: saturnWorld,
    uranus: uranusWorld, neptune: neptuneWorld, moon: moonWorld
  };
  (function () {
    for (var k in MOON_WORLDS) WORLD[k] = MOON_WORLDS[k];
  })();
  var PROBE_WORLD = {};
  (function () { for (var k in WORLD) PROBE_WORLD[k] = new V3(); })();

  var _vsopTmp = [0, 0, 0], _moonGeo = [0, 0, 0];
  /* VSOP87A's Earth series is already the Earth's centre (verified against
     Horizons: 58 km from body 399, 4756 km from the EMB). The EMB -> Earth
     reflex is therefore not applied again; doing so would add a 4.8" error. */
  function computeSystem(jdTT, dst) {
    var T = (jdTT - J2000) / 365250.0, i, w;
    for (i = 0; i < 8; i++) {
      vsopXYZ(i, T, _vsopTmp);
      w = dst ? dst[EPH_KEYS[i]] : WORLD[EPH_KEYS[i]];
      w.set(_vsopTmp[0] * AU, _vsopTmp[2] * AU, -_vsopTmp[1] * AU);
    }
    lunarGeocentric(jdTT, _moonGeo);
    var ew = dst ? dst.earth : earthWorld;
    var mw = dst ? dst.moon : moonWorld;
    mw.set(ew.x + _moonGeo[0], ew.y + _moonGeo[2], ew.z - _moonGeo[1]);
    for (i = 0; i < MOON_ELEMS.length; i++) {
      var el = MOON_ELEMS[i];
      moonRelative(el, jdTT, _rel);
      var pw = dst ? dst[el.parent] : WORLD[el.parent];
      var ow = dst ? dst[el.key] : WORLD[el.key];
      ow.set(pw.x + _rel[0], pw.y + _rel[1], pw.z + _rel[2]);
    }
  }

  /* ---- throttled live update ----
     computeSystem() above is the canonical, unthrottled recompute. The render
     loop uses these split writers instead so the expensive VSOP87A series can
     run at a rate that matches what is on screen. Both paths call the same
     primitives with the same jdTT, so a split update at a given JD is
     bit-identical to computeSystem() at that JD — positions stay a pure
     function of absolute time. */
  var EPH_NEAR_SAT = [];    // satellites within 1e6 km of their parent (fast tier)
  var EPH_FAR_SAT = [];     // the rest (slow tier)
  (function () {
    for (var i = 0; i < MOON_ELEMS.length; i++) {
      (MOON_ELEMS[i].a_m >= 1e9 ? EPH_FAR_SAT : EPH_NEAR_SAT).push(MOON_ELEMS[i]);
    }
  })();

  /* 8 planets + Earth's Moon, written straight into WORLD */
  function computePlanetsLive(jdTT) {
    var T = (jdTT - J2000) / 365250.0, i;
    for (i = 0; i < 8; i++) {
      vsopXYZ(i, T, _vsopTmp);
      var w = WORLD[EPH_KEYS[i]];
      w.set(_vsopTmp[0] * AU, _vsopTmp[2] * AU, -_vsopTmp[1] * AU);
    }
    lunarGeocentric(jdTT, _moonGeo);
    moonWorld.set(earthWorld.x + _moonGeo[0], earthWorld.y + _moonGeo[2], earthWorld.z - _moonGeo[1]);
  }
  /* one tier of non-lunar satellites: world = parent (already current) + rel */
  function computeSatelliteSet(jdTT, list) {
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      moonRelative(el, jdTT, _rel);
      var pw = WORLD[el.parent], ow = WORLD[el.key];
      ow.set(pw.x + _rel[0], pw.y + _rel[1], pw.z + _rel[2]);
    }
  }

  /* ---- IAU WGCCRE 2015 orientation ---- */
  var ROT_ELEMS = {
    sun:     { ra: 286.13,    dra: 0,        dec: 63.87,    ddec: 0,       w0: 84.176,  wd: 14.1844 },
    mercury: { ra: 281.0103,  dra: -0.0328,  dec: 61.4155,  ddec: -0.0049, w0: 329.5988, wd: 6.1385108 },
    venus:   { ra: 272.76,    dra: 0,        dec: 67.16,    ddec: 0,       w0: 160.20,  wd: -1.4813688 },
    earth:   { ra: 0.0,       dra: -0.641,   dec: 90.0,     ddec: -0.557,  w0: 190.147, wd: 360.9856235 },
    moon:    { ra: 269.9949,  dra: 0.0031,   dec: 66.5392,  ddec: 0.0130,  w0: 38.3213, wd: 13.17635815 },
    mars:    { ra: 317.269202, dra: -0.10927547, dec: 54.432516, ddec: -0.05827105, w0: 176.049863, wd: 350.891982443297 },
    jupiter: { ra: 268.056595, dra: -0.006499, dec: 64.495303, ddec: 0.002413, w0: 284.95, wd: 870.5360000 },
    saturn:  { ra: 40.589,    dra: -0.036,   dec: 83.537,   ddec: -0.004,  w0: 38.90,   wd: 810.7939024 },
    uranus:  { ra: 257.311,   dra: 0,        dec: -15.175,  ddec: 0,       w0: 203.81,  wd: -501.1600928 },
    neptune: { ra: 299.36,    dra: 0,        dec: 43.46,    ddec: 0,       w0: 249.978, wd: 541.1397757 }
  };
  var _qa = new THREE.Quaternion(), _qm = new THREE.Matrix4();
  var _ax = new V3(), _ay = new V3(), _az = new V3();
  var _au = new V3(), _ap = new V3(), _at = new V3();

  function planetAxes(name, jdTT) {
    var o = ROT_ELEMS[name];
    if (!o) return false;
    var T = (jdTT - J2000) / 36525.0, d = jdTT - J2000;
    var ra = (o.ra + o.dra * T) * D2R, dec = (o.dec + o.ddec * T) * D2R;
    var cd = Math.cos(dec);
    eqToWorld(cd * Math.cos(ra), cd * Math.sin(ra), Math.sin(dec), _ap);
    /* node of the body equator on the ICRF equator */
    var nr = ra + Math.PI / 2;
    eqToWorld(Math.cos(nr), Math.sin(nr), 0, _au);
    var W = (o.w0 + o.wd * d) * D2R, cw = Math.cos(W), sw = Math.sin(W);
    _at.crossVectors(_ap, _au);
    _ax.copy(_au).multiplyScalar(cw).addScaledVector(_at, sw).normalize();
    _ay.copy(_ap);
    _az.crossVectors(_ax, _ay).normalize();
    return true;
  }
  function spinAngleDeg(name, jdTT) {
    var o = ROT_ELEMS[name];
    if (!o) return 0;
    return norm360(o.w0 + o.wd * (jdTT - J2000));
  }
  function subsolarLongitudeDeg(jdTT) {
    planetAxes('earth', jdTT);
    _at.copy(sunWorld).sub(earthWorld).normalize();
    return norm360(Math.atan2(-_at.dot(_az), _at.dot(_ax)) * DEG);
  }

  /* ---- golden-value residuals against JPL Horizons -------------------------
     Pure: no scene, no DOM. reportAt(ms) returns one probe report (the page
     passes probeReport; dist/ephemeris.mjs's test passes a computeSystem
     adapter), and the maths is identical either way - which is the point, since
     this is the function CI gates on.

     expected: { 'YYYY-MM-DD': { body: [x, y, z] } } in AU, ecliptic J2000,
     at 00:00 TDB on that date. Arcseconds are the angle between the computed
     and the expected position vector, which is the honest measure for a
     direction-dominated comparison. */
  function horizonsResiduals(expected, reportAt) {
    var out = [], worstP = 0, worstM = 0;
    for (var d in expected) {
      var ms = Date.parse(d + 'T00:00:00Z') - 69184;   /* 00:00 TDB = 23:58:50.816 UTC */
      var r = reportAt(ms);
      for (var name in expected[d]) {
        var ex = expected[d][name], got = name === 'moon' ? r.moon : r.planets[name];
        if (!got) continue;
        var gx = got.x_AU, gy = -got.z_AU, gz = got.y_AU;   /* world -> ecliptic */
        var dot = gx * ex[0] + gy * ex[1] + gz * ex[2];
        var ng = Math.sqrt(gx * gx + gy * gy + gz * gz), ne = Math.sqrt(ex[0] * ex[0] + ex[1] * ex[1] + ex[2] * ex[2]);
        var ang = Math.acos(Math.max(-1, Math.min(1, dot / (ng * ne)))) * DEG * 3600;
        if (name === 'moon') worstM = Math.max(worstM, ang); else worstP = Math.max(worstP, ang);
        out.push({ date: d, body: name, arcsec: ang });
      }
    }
    return { results: out, worstPlanet_arcsec: worstP, worstMoon_arcsec: worstM };
  }
