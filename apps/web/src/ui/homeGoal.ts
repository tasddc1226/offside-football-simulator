import { loadHOF } from '@offside/game/hof-store';
import { careerGoal } from '@offside/app-core/careerGoal';

export const homeGoal = () => careerGoal(loadHOF());
