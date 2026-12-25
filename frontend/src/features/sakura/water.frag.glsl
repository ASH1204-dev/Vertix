// Logo alpha displacement and edge sampling adapted from collidingScopes/liquid-logo.
// Copyright (c) 2025 Alan Ang, MIT. See /licenses/liquid-logo.txt.
precision mediump float;
varying vec2 uv;
uniform sampler2D u_word, u_sky;
uniform vec2 u_size;
uniform vec3 u_pointer;
uniform vec4 u_view;
uniform float u_time, u_progress;

float wave(vec2 p, float t) {
  return sin(p.x * 8.0 + p.y * 11.0 - t)
    + .42 * sin(p.x * 19.0 - p.y * 7.0 + t * .66);
}

float ink(vec2 p) { return texture2D(u_word, p).a; }

void main() {
  float t = u_progress;
  vec2 p = uv - .5;
  float aspect = u_size.x / u_size.y;
  float width = min(aspect < 1.0 ? .98 : .74, 1.17/aspect);
  vec2 title = p/vec2(width,width*aspect*.36) + .5;
  if (abs(title.x-.5) >= .497 || abs(title.y-.5) >= .495) {
    gl_FragColor = vec4(0.);
    return;
  }

  vec2 stretch = vec2(clamp(aspect,.82,2.05),1.);
  vec2 field = p*stretch;
  float phase = p.y*13.0 - u_time*.96 - t*4.2 + 1.6*p.x;
  float radius = length((uv-u_pointer.xy)*stretch);
  float ripple = sin(52.0*radius-2.6*u_time)*exp(-8.0*radius)*u_pointer.z;
  float fluid = wave(field,u_time*.54);
  title += vec2(fluid*.0046 + ripple*.013,
    wave(field.yx+vec2(.9,1.4),-u_time*.44)*.009 + ripple*.016);
  float a = ink(title);
  vec2 dx = vec2(.0028,.0);
  vec2 dy = vec2(.0,.0078);
  vec2 normal = vec2(ink(title-dx)-ink(title+dx),ink(title-dy)-ink(title+dy));
  float rim = clamp(length(normal),0.0,1.0);
  float glint = clamp(.38+dot(normal,vec2(-.42,.58)),.08,.91);
  float caustic = pow(.5+.5*sin(field.y*28.0 + field.x*8.0 + fluid*1.75),9.0);

  // Only the strokes refract the landscape. The live scene shows through the rest.
  vec2 refraction = u_view.xy + p*u_view.zw
    + (normal*vec2(.046,.124) + vec2(.018,.072)*fluid) * (1.0-.8*t);
  vec3 sky = texture2D(u_sky,refraction).rgb;
  vec3 mist = mix(vec3(.92,.78,.79),vec3(.82,.89,.96),.5+.42*sin(phase+fluid));
  vec3 water = mix(sky,mist,.27+.13*caustic+.055*fluid);
  water += mist*rim*(glint-.23)*.68;
  // As the letterforms get small the material takes on the masthead's ink.
  float settle = smoothstep(.18,.86,t);
  vec3 color = mix(water,vec3(.92,.89,.84),settle);
  float covered = clamp(a*(.78+.22*settle)+rim*.25,0.0,1.0);
  color += (fract(52.9829189 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*.016;
  gl_FragColor = vec4(max(vec3(0.),color),covered);
}
