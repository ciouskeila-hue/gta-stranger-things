shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D albedo_texture : source_color, filter_linear_mipmap;
uniform vec4 albedo_color : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform float base_roughness : hint_range(0.0, 1.0) = 0.65;
uniform float sweat_intensity : hint_range(0.0, 1.0) = 0.0;
uniform float sweat_flow_speed : hint_range(0.0, 2.0) = 0.4;

// Procedural micro-perspiration noise
float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float sweat_droplets(vec2 uv, float time) {
    vec2 st = uv * 35.0;
    st.y -= time * sweat_flow_speed * 0.15;
    vec2 id = floor(st);
    vec2 f = fract(st);
    float h = hash(id);
    if (h > 0.45) {
        float d = length(f - vec2(0.5, 0.5));
        float drop = smoothstep(0.35, 0.05, d) * (h * 0.8 + 0.2);
        return drop;
    }
    return 0.0;
}

void fragment() {
    vec4 tex = texture(albedo_texture, UV);
    // If texture is unbound, use albedo_color directly
    if (tex.a > 0.001) {
        ALBEDO = tex.rgb * albedo_color.rgb;
    } else {
        ALBEDO = albedo_color.rgb;
    }
    
    // Calculate dynamic perspiration drops and sheen
    float drops = sweat_droplets(UV, TIME) * sweat_intensity;
    
    // Clearcoat simulation: sweat reduces roughness to high specular shine
    ROUGHNESS = clamp(base_roughness * (1.0 - sweat_intensity * 0.65) - drops * 0.35, 0.04, 0.95);
    METALLIC = 0.0;
    
    // Sweating skin has higher Fresnel specularity and clearcoat luster
    SPECULAR = clamp(0.5 + sweat_intensity * 0.35 + drops * 0.4, 0.0, 1.0);
    
    // Normal perturbation for dripping sweat droplets
    vec3 sweat_normal = vec3(0.0, 0.0, 1.0);
    if (drops > 0.05) {
        sweat_normal.xy = (fract(UV * 35.0) - vec2(0.5)) * drops * 1.5;
        sweat_normal = normalize(sweat_normal);
    }
    NORMAL = mix(NORMAL, (VIEW_MATRIX * vec4(sweat_normal, 0.0)).xyz, drops * 0.5);
}