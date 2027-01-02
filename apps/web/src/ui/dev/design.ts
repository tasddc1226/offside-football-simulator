// T-11-1016 디자인 견본 입구(design.html). 게임을 켜지 않고 견본 화면만 그린다.
import { mount } from 'svelte';
import '../../style.css';
import MainNav from '../MainNav.svelte';
import { appState } from '../state.svelte.js';
import DesignSample from './DesignSample.svelte';

const target = document.getElementById('app')!;
// 머리의 뒤로 · 소식 · 설정과 하단 메뉴가 나오는, 내 구단 안쪽 화면인 것처럼 그린다.
appState.screen = 'funds';
mount(DesignSample, { target });
mount(MainNav, { target });
