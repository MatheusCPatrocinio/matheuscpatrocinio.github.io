// Conference calendar (/conferences/). Data comes from _data/conferences.json.
(function(){
  "use strict";

  var MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  var TODAY = new Date();
  TODAY.setHours(0,0,0,0);

  var REGIONS = [
    {k:"all",    l:"All"},
    {k:"US",     l:"US"},
    {k:"Europe", l:"Europe"},
    {k:"Brazil", l:"Brazil"},
    {k:"LatAm",  l:"LatAm"}
  ];
  // Which data regions a chip shows. A chip missing from this map shows only
  // entries whose own region equals it. LatAm is a roll-up: Brazil keeps its
  // own chip and also appears under LatAm, and Chile appears under LatAm only.
  var REGION_ROLLUP = {
    LatAm: ["LatAm", "Brazil", "Chile"]
  };
  var FITS = [
    {k:"all",   l:"All"},
    {k:"expectations", l:"Expectations"},
    {k:"top",   l:"Top tier"}
  ];

  var state = {region:"all", fit:"all"};
  try{
    var saved = localStorage.getItem("macro-cal-filters");
    if(saved){
      var p = JSON.parse(saved);
      if(p && p.region) state.region = p.region;
      if(p && p.fit) state.fit = p.fit;
      // A chip that no longer exists would leave the list filtered with nothing lit.
      if(!REGIONS.some(function(r){ return r.k === state.region; })) state.region = "all";
      if(!FITS.some(function(f){ return f.k === state.fit; })) state.fit = "all";
    }
  }catch(e){}

  var ENTRIES = [];
  var BANDS = [];
  var META = {};

  function parse(s){ var a = String(s).split("-"); return new Date(+a[0], +a[1]-1, +a[2]); }
  function days(d){ return Math.round((d - TODAY)/86400000); }
  function keyDate(e){ return e.deadline || e.expected; }
  function sortKey(e){ return parse(keyDate(e)).getTime(); }

  function urgency(n){
    if(n < 0) return "closed";
    if(n <= 7) return "urgent";
    if(n <= 30) return "soon";
    return "open";
  }

  // A published deadline that has gone by counts as closed, even before the
  // data file is edited.
  function effStatus(e){
    return e.status === "open" && days(parse(e.deadline)) < 0 ? "missed" : e.status;
  }

  function inRegion(e){
    if(state.region === "all") return true;
    var set = REGION_ROLLUP[state.region] || [state.region];
    return set.indexOf(e.region) !== -1;
  }

  function matches(e){
    if(!inRegion(e)) return false;
    if(state.fit === "expectations" && e.fit !== "expectations") return false;
    if(state.fit === "top"   && !e.topTier) return false;
    return true;
  }

  function rowHTML(e){
    var isEst = e.status === "est";
    var d = parse(keyDate(e));
    var n = days(d);
    var u = urgency(n);

    var dateBlock, countdown;
    if(isEst){
      dateBlock = '<span class="d">' + (e.expectedLabel || ("~" + MONTHS[d.getMonth()])) + '</span>' +
                  '<span class="y">' + d.getFullYear() + '</span>';
      countdown = '<span class="c c-mute">estimated</span>';
    } else {
      dateBlock = '<span class="d">' + MONTHS[d.getMonth()].toUpperCase() + " " + d.getDate() + '</span>' +
                  '<span class="y">' + d.getFullYear() + '</span>';
      if(n < 0){
        countdown = '<span class="c c-mute">' + Math.abs(n) + 'd ago</span>';
      } else if(n === 0){
        countdown = '<span class="c c-urgent">today</span>';
      } else {
        countdown = '<span class="c c-' + u + '">' + n + (n === 1 ? ' day' : ' days') + '</span>';
      }
    }

    var pill;
    if(effStatus(e) === "missed") pill = '<span class="pill p-closed">Closed</span>';
    else if(isEst)              pill = '<span class="pill p-watch">Watch</span>';
    else if(u === "urgent")     pill = '<span class="pill p-urgent">Due now</span>';
    else if(u === "soon")       pill = '<span class="pill p-soon">Closing</span>';
    else if(u === "closed")     pill = '<span class="pill p-closed">Closed</span>';
    else                        pill = '<span class="pill p-open">Open</span>';

    var fitMark = e.fit === "expectations" ? '<span class="pill p-core">Expectations</span>'
                : e.fit === "macro" ? '<span class="tag">Macro</span>'
                : '<span class="tag">General</span>';

    var topMark = e.topTier ? '<span class="top-mark">Top tier</span>' : '';

    return '<article class="row' + (effStatus(e) === "missed" ? " dim" : "") + '">' +
      '<div class="when' + (isEst ? " est" : "") + '">' + dateBlock + countdown + '</div>' +
      '<div class="body">' +
        '<div class="title-line">' +
          '<h3><a href="' + e.url + '" target="_blank" rel="noopener">' + e.name + '</a></h3>' +
          pill + fitMark + topMark +
        '</div>' +
        '<p class="meta"><span class="sub">' + (e.subtitle || "") + '</span><span class="sep">·</span>' +
          '<span>' + e.place + '</span><span class="sep">·</span><span>' + e.dates + '</span></p>' +
        '<p class="note">' + e.note + '</p>' +
      '</div>' +
    '</article>';
  }

  function stat(k,v,sub){
    return '<div class="stat"><span class="k">' + k + '</span>' +
           '<span class="v">' + v + '<small>' + sub + '</small></span></div>';
  }

  function renderStats(){
    var visible = ENTRIES.filter(matches);
    var open = visible.filter(function(e){
                 return e.status === "open" && days(parse(e.deadline)) >= 0;
               }).sort(function(a,c){ return sortKey(a) - sortKey(c); });
    var core = visible.filter(function(e){ return e.fit === "expectations"; }).length;

    var nextV, nextSub;
    if(open.length){
      var nx = open[0];
      var nd = parse(nx.deadline);
      var n = days(nd);
      nextV = n === 0 ? "Today" : n + (n === 1 ? " day" : " days");
      nextSub = (nx.shortName || nx.name) + " · " + MONTHS[nd.getMonth()] + " " + nd.getDate();
    } else {
      nextV = "—";
      nextSub = "No open deadline matches these filters";
    }

    document.getElementById("stats").innerHTML =
      stat("Next deadline", nextV, nextSub) +
      stat("Open now", String(open.length), "Call published, still accepting") +
      stat("Expectations", String(core), "Venues where it is a named focus");
  }

  function render(){
    var host = document.getElementById("bands");
    var html = "";

    BANDS.forEach(function(b){
      var items = ENTRIES.filter(function(e){ return effStatus(e) === b.status && matches(e); })
                         .sort(function(a,c){ return sortKey(a) - sortKey(c); });
      html += '<section class="band">' +
        '<div class="band-head"><h2>' + b.heading + '</h2><span class="band-n">' + items.length + '</span></div>' +
        '<p class="band-note">' + b.note + '</p>';
      html += items.length
        ? '<div class="rows">' + items.map(rowHTML).join("") + '</div>'
        : '<p class="empty">Nothing in this band matches the current filters.</p>';
      html += '</section>';
    });

    host.innerHTML = html;
    renderStats();
  }

  function buildChips(hostId, opts, key){
    var host = document.getElementById(hostId);
    opts.forEach(function(o){
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.id = hostId + "-" + o.k;
      b.textContent = o.l;
      b.setAttribute("aria-pressed", state[key] === o.k ? "true" : "false");
      b.addEventListener("click", function(){
        state[key] = o.k;
        try{ localStorage.setItem("macro-cal-filters", JSON.stringify(state)); }catch(e){}
        Array.prototype.forEach.call(host.querySelectorAll("button.chip"), function(x){
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        render();
      });
      host.appendChild(b);
    });
  }

  function boot(data){
    META    = data.meta || {};
    BANDS   = data.bands || [];
    ENTRIES = data.entries || [];


    var updated = META.updated
      ? "Last updated " +
        parse(META.updated).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"}) + ". "
      : "";
    document.getElementById("foot").innerHTML = updated + (META.footer || "");

    document.getElementById("controls").hidden = false;
    document.getElementById("key").hidden = false;

    buildChips("f-region", REGIONS, "region");
    buildChips("f-fit", FITS, "fit");
    render();
  }

  boot(JSON.parse(document.getElementById("confcal-data").textContent));
})();
