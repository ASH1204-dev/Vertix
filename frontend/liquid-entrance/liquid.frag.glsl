// Logo alpha displacement and neighboring-texel edge sampling adapted from
// collidingScopes/liquid-logo (Alan Ang, MIT). See LICENSE-liquid-logo.txt.
precision mediump float;
varying vec2 uv;
uniform sampler2D u_word;
uniform sampler2D u_sky;
uniform bool u_sakura;
uniform vec4 u_view; // centre and span of the floating word's canvas in Fuji texture space
uniform vec2 u_size;
uniform vec3 u_pointer;
uniform vec3 u_surface[3];
uniform float u_matchSurface;
uniform float u_time, u_progress, u_concept;

float wave(vec2 p, float t) {
  return sin(p.x * 8.0 + p.y * 11.0 - t)
    + .42 * sin(p.x * 19.0 - p.y * 7.0 + t * .66);
}

vec3 atmosphere(vec2 p, float t) {
  if (u_concept < .5) {
    float light = exp(-4.4 * abs(p.y + .02 + .08 * sin(4.0*p.x))) *
      exp(-1.8 * abs(p.x));
    float strands = pow(.5 + .5 * sin(26.0*p.y + 3.4*p.x + wave(p,t)), 11.0);
    return vec3(.012,.019,.023) + vec3(.073,.103,.119) * light *
      (.55 + .34 * strands);
  }
  if (u_concept < 1.5) {
    float cool = exp(-2.5*dot(p+vec2(.54,-.09),p+vec2(.54,-.09)));
    float warm = exp(-3.2*dot(p-vec2(.43,.16),p-vec2(.43,.16)));
    return vec3(.038,.052,.052) + cool*vec3(.105,.155,.139)
      + warm*vec3(.105,.087,.073) + .010*wave(p,t)*vec3(.86,.83,.76);
  }
  float band = exp(-4.7 * abs(p.y + .12*p.x + .036*sin(p.x*7.)));
  float contour = 1.0 - smoothstep(.03,.13,abs(sin(63.0*p.y + 8.0*p.x + 1.4*wave(p,t*.31))));
  return vec3(.038,.054,.057) + band * (vec3(.087,.116,.106)
    + contour * vec3(.044,.055,.042));
}

float currentPhase(vec2 p, float t) {
  return p.y*13.0 - u_time*.96 - t*4.2 + 1.6*p.x;
}

float plate(vec2 p, float t, float phase) {
  if (u_concept < .5) {
    vec2 aperture = p / vec2(.10 + 1.75*t, .045 + 1.06*t*t);
    return length(aperture) - 1.0 + .062*wave(p*1.3,u_time*.3);
  }
  if (u_concept < 1.5) {
    float center = p.y*.36 + .042*sin(p.y*6.7-u_time*.44);
    float side = sign(p.x+center);
    float surge = .033*sin(phase+side*.92+.6*sin(.58*phase))
      + .012*sin(2.2*phase + side*1.7);
    float width = 1.04*t-.067;
    return abs(p.x+center) - width - surge*smoothstep(.02,.28,t);
  }
  float boundary = -p.y - .101*p.x + .019*wave(p,u_time*.29);
  return boundary + .57 - 1.32*t;
}

float ink(vec2 p) { return texture2D(u_word, p).a; }

void main() {
  float t = u_progress;
  vec2 p = uv - .5;
  float aspect = u_size.x / u_size.y;
  vec2 field = p * vec2(clamp(aspect, .82, 2.05), 1.0);
  bool chromatic = u_concept > .5 && u_concept < 1.5;
  float phase = currentPhase(p,t);
  float covered = 1.0;
  float remaining = 1.0;
  vec2 drift = field - (u_pointer.xy-.5)*vec2(clamp(aspect,.82,2.05),1.);
  float radius = length(drift);
  float ripple = sin(52.0*radius-2.6*u_time)*exp(-8.0*radius)*u_pointer.z;
  vec3 color = vec3(0.);
  if (!u_sakura) {
    float d = plate(p,t,phase);
    float lip = exp(-abs(d) * (u_concept < .5 ? 39.0 : 124.0));
    float opening = smoothstep(.08,.26,t);
    float coverage = smoothstep(-.007,.008,d);
    if (chromatic) {
      float thickness = .036 + .016 * (.5+.5*sin(phase+.9));
      float film = smoothstep(-.018,thickness,d);
      float ripples = pow(.5+.5*sin(d*252.0 - 1.3*phase),4.0);
      // A transparent film rides ahead of the thicker body of water.
      coverage = clamp(film + .10*ripples*exp(-abs(d-.018)*67.0),0.0,1.0);
    }
    covered = mix(1.0,coverage,opening);
    remaining = 1.0 - smoothstep(.86,1.0,t);
    color = atmosphere(field,u_time*.30);
    // Share the CSS surface stops as the diagonal curtain opens.
    vec3 surface = uv.x < .5 ? mix(u_surface[0],u_surface[1],uv.x*2.0)
      : mix(u_surface[1],u_surface[2],uv.x*2.0-1.0);
    color = mix(color,surface,smoothstep(.025,.34,t)*u_matchSurface);
    if (chromatic) {
      float trailing = exp(-abs(d-.044)*57.0) * (.5+.5*sin(phase*1.37-d*94.0));
      float glancing = pow(.5+.5*sin(phase*.75),2.0);
      color += opening * (lip*(.042+.07*glancing)+trailing*.047) * vec3(.68,.83,.79);
      color += ripple*.013*vec3(.68,.83,.79);
    } else {
      color += (lip*opening*.22 + ripple*.017) * vec3(.68,.83,.79);
    }
  }
  float width = u_sakura ? min(aspect < 1.0 ? .98 : .74, 1.17/aspect) : min(.84, 1.56/aspect);
  float height = width*aspect*.36;
  vec2 q = p;
  float release = smoothstep(.04,.83,t);

  if (u_concept < .5) {
    q /= vec2(1.0+release*.47,1.0+release*.94);
  } else if (u_sakura) {
    covered = 0.0;
  } else if (u_concept < 1.5) {
    q.y += .047;
    q.x -= sign(q.x+.30*q.y)*release*.23;
    q.y -= q.x*release*.47;
    q.y /= 1.0+.66*release;
  } else {
    q.y += .025 + q.x*.12 + release*.33;
    q.y /= max(.24, 1.0-release*.82);
    q.x *= 1.0-release*.12;
  }

  vec2 title = q/vec2(width,height) + .5;
  if (abs(title.x-.5)<.497 && abs(title.y-.5)<.495 && (u_sakura || covered > .02)) {
    float fluid = wave(field,u_time*.54);
    title += vec2(fluid*.0046 + ripple*.013,
      wave(field.yx+vec2(.9,1.4),-u_time*.44)*.009 + ripple*.016);
    float a = ink(title);
    vec2 dx = vec2(u_sakura ? .0028 : .0044,.0);
    vec2 dy = vec2(.0,u_sakura ? .0078 : .0134);
    vec2 normal = vec2(ink(title-dx)-ink(title+dx),ink(title-dy)-ink(title+dy));
    float rim = clamp(length(normal),0.0,1.0);
    float glint = clamp(.38+dot(normal,vec2(-.42,.58)),.08,.91);
    float caustic = pow(.5+.5*sin(field.y*28.0 + field.x*8.0 + fluid*1.75),9.0);
    if (u_sakura) {
      // Only the strokes refract the landscape. The live scene shows through the rest.
      vec2 refraction = u_view.xy + p*u_view.zw
        + (normal*vec2(.046,.124) + vec2(.018,.072)*fluid) * (1.0-.8*t);
      vec3 sky = texture2D(u_sky,refraction).rgb;
      vec3 mist = mix(vec3(.92,.78,.79),vec3(.82,.89,.96),.5+.42*sin(phase+fluid));
      vec3 water = mix(sky,mist,.27+.13*caustic+.055*fluid);
      water += mist*rim*(glint-.23)*.68;
      // As the letterforms get small the material takes on the masthead's ink.
      float settle = smoothstep(.18,.86,t);
      color = mix(water,vec3(.92,.89,.84),settle);
      covered = clamp(a*(.78+.22*settle)+rim*.25,0.0,1.0);
    } else {
      vec3 lifted = atmosphere(field+normal*.089+vec2(.04+fluid*.023,.23+fluid*.047),u_time*.32);
      vec3 tint = u_concept < .5 ? vec3(.47,.65,.72) :
        (chromatic ? mix(vec3(.54,.76,.68),vec3(.71,.71,.65),smoothstep(-.35,.35,field.x+fluid*.09)) :
        vec3(.64,.74,.61));
      float form = a*(.12+.062*fluid+.17*caustic) + rim*glint*.72;
      vec3 water = lifted * 1.22 + tint*form;
      if (chromatic) {
        float transparentForm = a*(.06+.039*fluid+.095*caustic) + rim*glint*.56;
        water = lifted * 1.08 + tint*transparentForm;
        color = mix(color,water,clamp(a*.59+rim*.42,0.0,1.0));
      } else {
        color = mix(color,water,clamp(a*.77+rim*.48,0.0,1.0));
      }
    }
  }
  // Very fine grain keeps the dark field from banding.
  color += (fract(52.9829189 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*.016;
  gl_FragColor = vec4(max(vec3(0.),color),covered*remaining);
}
