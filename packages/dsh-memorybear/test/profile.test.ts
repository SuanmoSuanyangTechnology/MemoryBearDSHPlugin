/**
 * Profile parsing and prompt rendering: the server's inline XML sections must
 * not leak tags, and fields mirrored in `intermediate_outputs` must appear once.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseProfileSections, profileEntity, renderProfile } from '../src/services/profile.js';

test('parseProfileSections accepts hyphenated and underscored tags and strips every tag', () => {
    const parsed = parseProfileSections(
        '<user-info>\n<core-facts>[\'喜欢柯基\']</core-facts>\n<beliefs-or-stances>[\'务实\']</beliefs-or-stances>\n<aliases-name>[\'小陈\']</aliases-name>\n</user-info>',
    );
    assert.equal(parsed.rest, '');
    assert.deepEqual(parsed.sections.core_facts, ['喜欢柯基']);
    assert.deepEqual(parsed.sections.beliefs_or_stances, ['务实']);
    assert.deepEqual(parsed.extras, [{ key: 'aliases_name', items: ['小陈'] }]);
    assert.equal(/[<>]/.test(JSON.stringify(parsed)), false);
});

test('profileEntity merges intermediate values with answer sections without duplicates', () => {
    const entity = profileEntity({
        answer: '<user-info><interests>[\'柯基\', \'冲浪\']</interests><goals>[\'学会冲浪\']</goals></user-info>',
        intermediate_outputs: [{ data: { interests: ['柯基'], description: '设计师' } }],
    });
    assert.deepEqual(entity, {
        summary: '',
        fields: [
            { key: 'interests', label: 'Interests', items: ['柯基', '冲浪'] },
            { key: 'goals', label: 'Goals', items: ['学会冲浪'] },
        ],
        description: '设计师',
    });
});

test('renderProfile drops inline tags and does not repeat fields or values', () => {
    const text = renderProfile({
        answer: '<user-info>\n<core-facts>[\'喜欢柯基\', \'住在上海\']</core-facts>\n<interests>[\'柯基\', \'冲浪\']</interests>\n<goals>[\'学会冲浪\']</goals>\n</user-info>',
        intermediate_outputs: [{
            data: {
                core_facts: ['喜欢柯基', '住在上海'],
                interests: ['柯基', '冲浪'],
                description: '一名设计师；周末去海边',
            },
        }],
    });
    assert.doesNotMatch(text, /<\/?[a-z][\w-]*>/i);
    assert.equal(text.match(/喜欢柯基/g)?.length, 1);
    assert.equal(text.match(/住在上海/g)?.length, 1);
    assert.equal(text.match(/学会冲浪/g)?.length, 1);
    assert.match(text, /^Core facts:\n- 喜欢柯基\n- 住在上海/m);
    assert.match(text, /Interests:\n- 柯基\n- 冲浪/m);
    assert.match(text, /Goals:\n- 学会冲浪/m);
    assert.match(text, /Description:\n- 一名设计师\n- 周末去海边/);
});

test('renderProfile keeps free text and answer-only sections without tags', () => {
    const text = renderProfile({
        answer: '<user-info>喜欢柯基的设计师<anchors>[\'团子\']</anchors><aliases-name>[\'小陈\']</aliases-name></user-info>',
        intermediate_outputs: [],
    });
    assert.equal(text, '喜欢柯基的设计师\n\nAnchors:\n- 团子\n\nAliases name:\n- 小陈');
});

test('renderProfile returns an empty string for an empty profile', () => {
    assert.equal(renderProfile({ answer: '<user-info>\n</user-info>', intermediate_outputs: [] }), '');
});
