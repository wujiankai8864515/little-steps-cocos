#!/usr/bin/env python3
"""Check ownership, original UUID preservation, serialized references and content."""
import json,re,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
errors=[];uuids={}
for p in (root/'assets').rglob('*.meta'):
 try:data=json.loads(p.read_text())
 except Exception as e:errors.append(f'{p}: {e}');continue
 uid=data.get('uuid')
 if uid in uuids:errors.append(f'重复 UUID: {p} / {uuids[uid]}')
 if uid:uuids[uid]=p
for p in (root/'assets/art').rglob('*'):
 if p.suffix in ['.ts','.js']:errors.append(f'资产层包含脚本: {p}')
for p in (root/'assets').rglob('*'):
 if p.suffix.lower() in {'.mp3','.wav','.ogg','.m4a','.aac','.caf'}:errors.append(f'禁止提交音频资源: {p}')
for p in (root/'assets/mods').rglob('*.ts'):
 if p.name == 'GameAudioSilencer.ts': continue
 text=p.read_text()
 if re.search(r'\bAudioSource\b|\bAudioClip\b|playOneShot|audioEngine', text):
  errors.append(f'Mod 脚本禁止引用音频 API: {p}')
for p in (root/'assets/foundation').rglob('*.ts'):
 text=p.read_text()
 if re.search(r"from\s+['\"][^'\"]*(?:mods|art|cc)['\"]",text):errors.append(f'基础框架反向依赖: {p}')
for p in (root/'assets/mods').rglob('manifest.json'):
 generated=p.with_name('ModManifest.ts').read_text()
 if json.loads(p.read_text())!=json.loads(generated.split('export const manifest = ',1)[1].split(' as const;',1)[0]):errors.append(f'清单与代码不一致: {p}')
for p in (root/'assets/art/dramas').rglob('chapters/**/*.json'):
 value=json.loads(p.read_text())
 if not all(k in value for k in ['chapter','page','background','roles','dialogue','choices']):errors.append(f'剧情缺少字段: {p}')
for p in (root/'assets').rglob('*.prefab'):
 data=json.loads(p.read_text());limit=len(data)
 if any(isinstance(x,dict) and x.get('__type__') in {'cc.AudioSource','cc.AudioClip'} for x in data):
  errors.append(f'Prefab 禁止挂载音频组件: {p}')
 def walk(v):
  if isinstance(v,dict):
   if '__id__' in v and not 0<=v['__id__']<limit:errors.append(f'Prefab 内部引用越界: {p}')
   for x in v.values():walk(x)
  elif isinstance(v,list):
   for x in v:walk(x)
 walk(data)
baseline=root/'docs/migration-uuid-baseline.json'
if baseline.exists():
 for uid in json.loads(baseline.read_text()):
  if uid not in uuids:errors.append(f'迁移丢失原 UUID: {uid}')
engine=root/'settings/v2/packages/engine.json'
if engine.exists():
 cfg=json.loads(engine.read_text())
 mods=cfg.get('modules',{}).get('configs',{}).get('defaultConfig',{}).get('cache',{})
 if mods.get('audio',{}).get('_value') is not False:errors.append('引擎 audio 模块必须关闭')
 include=cfg.get('modules',{}).get('configs',{}).get('defaultConfig',{}).get('includeModules',[])
 if 'audio' in include:errors.append('includeModules 不得包含 audio')
if errors:
 print('\n'.join(errors));sys.exit(1)
print(f'Asset checks passed: {len(uuids)} primary UUIDs, foundation boundary, mod manifests, content and prefab structure')
